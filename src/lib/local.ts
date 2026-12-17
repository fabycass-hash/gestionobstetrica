import type { DB, Entry, Row } from "./db";
import { derive } from "./transfer";
import { initial, restoreBatch, tables, validateBatch } from "./records.mjs";

const enc = new TextEncoder();
type Vault = {
  salt: Uint8Array<ArrayBuffer>;
  iv: Uint8Array<ArrayBuffer>;
  cipher: ArrayBuffer;
  tag: string;
};
type Session = {
  last?: { tag: string; revision: string; plan: string; expires: number };
  login: string;
  id: string;
  key: CryptoKey;
  salt: Vault["salt"];
};
let active: Session | undefined;
const storage = new Promise<IDBDatabase>((resolve, reject) => {
  const open = indexedDB.open("ayelen-local", 1);
  open.onupgradeneeded = () => open.result.createObjectStore("profiles");
  open.onsuccess = () => resolve(open.result);
  open.onerror = () => reject(open.error);
});
async function transaction(id: string, change?: { tag?: string; next: Vault }) {
  const db = await storage;
  return new Promise<Vault | undefined>((resolve, reject) => {
    const tx = db.transaction("profiles", change ? "readwrite" : "readonly");
    const store = tx.objectStore("profiles"),
      get = store.get(id);
    get.onsuccess = () => {
      if (!change) return;
      if (get.result?.tag !== change.tag) {
        tx.abort();
        return;
      }
      store.put(change.next, id);
      store.put(change.next.tag, id + ":tag");
    };
    tx.oncomplete = () => resolve(get.result);
    tx.onabort = () =>
      reject(
        Error(
          "No se guardó. Revisa el espacio y los cambios en otras pestañas.",
        ),
      );
  });
}
// Poll a tiny commit marker. Unchanged tabs never load or decrypt attachments.
async function unchanged(s: Session, query: URLSearchParams) {
  const last = s.last;
  if (
    !last ||
    query.get("rev") !== last.revision ||
    query.get("plan") !== last.plan ||
    (last.expires > 0 && last.expires <= Date.now() && last.plan !== "Vencido")
  )
    return false;
  const db = await storage;
  return new Promise<boolean>((resolve, reject) => {
    const req = db
      .transaction("profiles")
      .objectStore("profiles")
      .get(s.id + ":tag");
    req.onsuccess = () => resolve(req.result === last.tag);
    req.onerror = () => reject(req.error);
  });
}
function remember(s: Session, d: DB, tag: string) {
  const { revision, plan, expires } = d.session[0];
  s.last = { tag, revision, plan, expires: +expires };
}
async function read(v: Vault, key: CryptoKey): Promise<DB> {
  try {
    return JSON.parse(
      new TextDecoder().decode(
        await crypto.subtle.decrypt(
          { name: "AES-GCM", iv: v.iv },
          key,
          v.cipher,
        ),
      ),
    );
  } catch {
    throw Error("Clave incorrecta o copia dañada.");
  }
}
async function write(s: Session, d: DB, tag?: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    s.key,
    enc.encode(JSON.stringify(d)),
  );
  const nextTag = crypto.randomUUID();
  await transaction(s.id, {
    tag,
    next: { salt: s.salt, iv, cipher, tag: nextTag },
  });
  remember(s, d, nextTag);
}
function view(d: DB) {
  for (const file of d.files) delete file.content;
  return d;
}
function apply(d: DB, batch: Entry[]) {
  const time = new Date().toISOString().slice(0, 19).replace("T", " ");
  for (const [t, record] of batch) {
    const v = record as Row;
    if (t === "imported_audit") {
      d.audit_log.push(v);
      continue;
    }
    const index = d[t].findIndex((row) => row.id === v.id);
    d[t][index < 0 ? d[t].length : index] = {
      ...v,
      created_at: v.created_at || time,
    };
    d.audit_log.unshift({
      id: crypto.randomUUID(),
      user: "admin",
      action: v.void_reason ? "Anulación" : "Guardado",
      table_name: t,
      record_id: v.id,
      date: time,
    });
  }
}
function expire(d: DB) {
  const h = d.session[0];
  if (+h.expires > 0 && Date.now() >= +h.expires) h.plan = "Vencido";
}
type Input = {
  login: string;
  password: string;
  current: string;
  mode: string;
  batch: Entry[];
  rev: number;
  data: DB;
  code: string;
};
export async function api(route: string, input: unknown) {
  const b = input as Input;
  if (route === "logout") {
    active = undefined;
    return;
  }
  if (route === "access") {
    const { login, password, mode } = b;
    if (!/^[a-z0-9._-]{3,64}$/.test(login))
      throw Error("Usa de 3 a 64 letras, números, puntos o guiones.");
    const id = Array.from(
      new Uint8Array(
        await crypto.subtle.digest(
          "SHA-256",
          enc.encode("FR-local-v1:" + login),
        ),
      ),
      (x) => x.toString(16).padStart(2, "0"),
    ).join("");
    const owner =
      id === "eff6974a6de0fcf3e08473397c738a69fe355b6910acb7efa5c79a3f95919a7b";
    const v = await transaction(id);
    if (!v && mode === "login")
      throw Error(
        "Primera vez en este navegador. Elige Activar para crear tu perfil local.",
      );
    if (v && mode !== "login")
      throw Error("Este perfil ya existe. Inicia sesión.");
    if (!v && password.length < (owner ? 9 : 12))
      throw Error("Usa una contraseña de al menos 12 caracteres.");
    const salt = v?.salt ?? crypto.getRandomValues(new Uint8Array(16)),
      key = await derive(password, salt);
    const s = { login, id, key, salt };
    let d: DB;
    if (v) d = await read(v, key);
    else {
      d = Object.fromEntries([...tables, "audit_log"].map((t) => [t, []]));
      d.session = [
        {
          id: "admin",
          role: "Admin",
          revision: "1",
          plan: owner ? "Ilimitado" : "Prueba",
          expires: owner ? "0" : String(Date.now() + 72 * 3600000),
        },
      ];
      apply(d, initial(login));
      await write(s, d);
      navigator.storage?.persist?.().catch(() => {});
    }
    active = s;
    expire(d);
    if (v) remember(s, d, v.tag);
    return { token: crypto.randomUUID(), payments: false, db: view(d) };
  }
  const s = active;
  if (!s) throw Error("Inicia sesión.");
  if (route === "heartbeat") return;
  if (
    route.startsWith("updates?") &&
    (await unchanged(s, new URLSearchParams(route.split("?")[1])))
  )
    return null;
  const v = await transaction(s.id);
  if (!v) throw Error("No se encuentra la copia local.");
  let d: DB;
  try {
    d = await read(v, s.key);
  } catch (e) {
    window.dispatchEvent(new Event("session-end"));
    throw e;
  }
  expire(d);
  const h = d.session[0];
  if (route.startsWith("updates?")) {
    remember(s, d, v.tag);
    const q = new URLSearchParams(route.split("?")[1]);
    return q.get("rev") === h.revision && q.get("plan") === h.plan
      ? null
      : view(d);
  }
  if (route.startsWith("file/"))
    return d.files.find((f) => f.id === decodeURIComponent(route.slice(5)))
      ?.content;
  if (route === "password") {
    await read(v, await derive(b.current, v.salt));
    if (b.password.length < 12) throw Error("Usa al menos 12 caracteres.");
    const salt = crypto.getRandomValues(new Uint8Array(16)),
      next = { ...s, salt, key: await derive(b.password, salt) };
    await write(next, d, v.tag);
    if (active === s) active = next;
    return;
  }
  if (route === "activate") {
    const [payload, sig] = b.code.trim().split("."),
      [id, end] = payload.split(":");
    const decode = (x: string) =>
      Uint8Array.from(atob(x.replace(/-/g, "+").replace(/_/g, "/")), (c) =>
        c.charCodeAt(0),
      );
    const pub = await crypto.subtle.importKey(
      "raw",
      decode("49gVDiEACnUaMI6RZYc6Gpugs0fzi25Z5AsyGpuPXhc="),
      "Ed25519",
      false,
      ["verify"],
    );
    if (
      h.plan === "Ilimitado" ||
      id !== s.id ||
      !(+end > Date.now() && +end > +h.expires) ||
      !(await crypto.subtle.verify(
        "Ed25519",
        pub,
        decode(sig),
        enc.encode(payload),
      ))
    )
      throw Error("Licencia inválida o vencida.");
    h.plan = "Anual";
    h.expires = end;
    await write(s, d, v.tag);
    return;
  }
  if (h.plan === "Vencido") throw Error("Acceso de escritura vencido.");
  if (b.rev !== +h.revision)
    throw Error(
      "Hay cambios desde otra pestaña. Conserva tu texto y vuelve a abrir la ficha.",
    );
  if (route === "import" && b.rev === 1) {
    const batch = restoreBatch(s, b.data);
    for (const t of [...tables, "audit_log"]) d[t] = [];
    apply(d, batch);
  } else if (route === "save") {
    const batch = structuredClone(b.batch);
    for (const [t, r] of batch) {
      if (t === "clinical_notes" && r.void_reason)
        await read(v, await derive(String(r.signature), v.salt));
      for (const k of ["signature", "password", "password_hash", "created_at"])
        delete r[k];
    }
    validateBatch(
      s,
      Object.fromEntries(
        Object.entries(d).map(([t, rows]) => [t, rows.slice()]),
      ),
      batch,
    );
    apply(d, batch);
  } else throw Error("Operación no disponible.");
  h.revision = String(b.rev + 1);
  await write(s, d, v.tag);
  return view(d);
}
