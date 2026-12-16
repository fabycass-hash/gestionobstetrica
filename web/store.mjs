import { DatabaseSync, backup } from "node:sqlite";
import {
  randomBytes,
  randomUUID,
  createCipheriv,
  createDecipheriv,
  scrypt,
} from "node:crypto";
import { promisify } from "node:util";
import { mkdirSync, existsSync, renameSync } from "node:fs";
import { join } from "node:path";
import { rut } from "../src/lib/calculators.ts";
import { score } from "../src/lib/scales.ts";

export const DAY = 86400000;
const derive = (password, salt) =>
  promisify(scrypt)(password, salt, 32, {
    N: 32768,
    r: 8,
    p: 1,
    maxmem: 64 * 1024 * 1024,
  });
export function check(ok, message, status = 400) {
  if (!ok) throw Object.assign(new Error(message), { status, public: true });
}
function seal(key, context, value) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(context));
  return Buffer.concat([
    iv,
    cipher.update(JSON.stringify(value)),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
}
function open(key, context, blob) {
  const b = Buffer.from(blob),
    cipher = createDecipheriv("aes-256-gcm", key, b.subarray(0, 12));
  cipher.setAAD(Buffer.from(context));
  cipher.setAuthTag(b.subarray(-16));
  return JSON.parse(
    Buffer.concat([
      cipher.update(b.subarray(12, -16)),
      cipher.final(),
    ]).toString(),
  );
}
const tables = [
  "imported_audit",
  "users",
  "patients",
  "appointments",
  "clinical_notes",
  "prenatal_controls",
  "gyne_controls",
  "exams",
  "exam_states",
  "prescriptions",
  "scales_results",
  "invoices",
  "templates",
  "files",
  "clinic",
  "services",
];
const mutable = new Set([
  "users",
  "patients",
  "appointments",
  "templates",
  "services",
  "clinic",
]);
const initial = (login) => [
  ["users", { id: "admin", login, name: login, role: "Admin" }],
  ["services", { id: randomUUID(), name: "Control prenatal", price: "35000" }],
  [
    "templates",
    {
      id: randomUUID(),
      name: "Laboratorio",
      kind: "Exámenes",
      text: "Hemograma\nOrina completa",
    },
  ],
  [
    "templates",
    {
      id: randomUUID(),
      name: "Control",
      kind: "SOAP",
      soap_s: "Motivo de consulta: ",
      soap_o: "Signos vitales: ",
      soap_a: "Evaluación: ",
      soap_p: "Seguimiento: ",
    },
  ],
];
export function store(dir) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(join(dir, "web.db"));
  db.exec(`PRAGMA journal_mode=WAL;PRAGMA synchronous=FULL;PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS accounts(id TEXT PRIMARY KEY,login TEXT UNIQUE,salt BLOB,wrapped BLOB,trial INTEGER,paid INTEGER DEFAULT 0,unlimited INTEGER DEFAULT 0);
 CREATE TABLE IF NOT EXISTS events(account TEXT REFERENCES accounts(id),rev INTEGER,body BLOB NOT NULL,PRIMARY KEY(account,rev));
 CREATE TABLE IF NOT EXISTS receipts(payment TEXT PRIMARY KEY,account TEXT REFERENCES accounts(id));
 CREATE TRIGGER IF NOT EXISTS fixed_update BEFORE UPDATE ON events BEGIN SELECT RAISE(ABORT,'immutable');END;
 CREATE TRIGGER IF NOT EXISTS fixed_delete BEFORE DELETE ON events BEGIN SELECT RAISE(ABORT,'immutable');END;`);
  function atomic(fn) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const v = fn();
      db.exec("COMMIT");
      return v;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  function append({ id, key }, rev, batch) {
    const time = new Date().toISOString().slice(0, 19).replace("T", " ");
    db.prepare("INSERT INTO events VALUES(?,?,?)").run(
      id,
      rev,
      seal(key, id + ":" + rev, { time, batch }),
    );
  }
  async function register(login, password, plan = "trial") {
    check(
      typeof login === "string" && /^[a-z0-9_.-]{3,48}$/.test(login),
      "Usa de 3 a 48 letras minúsculas, números, puntos o guiones.",
    );
    check(
      typeof password === "string" &&
        password.length >= (plan === "owner" ? 9 : 12) &&
        password.length <= 256,
      "Revisa la longitud de tu contraseña.",
    );
    const id = randomUUID(),
      key = randomBytes(32),
      salt = randomBytes(16);
    const wrapped = seal(
      await derive(password, salt),
      id,
      key.toString("base64"),
    );
    atomic(() => {
      check(
        !db.prepare("SELECT 1 FROM accounts WHERE login=?").get(login),
        "Nombre de usuario no disponible.",
        409,
      );
      db.prepare(
        "INSERT INTO accounts(id,login,salt,wrapped,trial,unlimited) VALUES(?,?,?,?,?,?)",
      ).run(
        id,
        login,
        salt,
        wrapped,
        plan === "trial" ? Date.now() + 3 * DAY : 0,
        Number(plan === "owner"),
      );
      append({ id, key }, 1, initial(login));
    });
    return { id, key, login };
  }
  async function loginUser(login, password) {
    const msg = "Usuario o contraseña incorrectos.";
    check(
      typeof login === "string" &&
        typeof password === "string" &&
        password.length <= 256,
      msg,
      401,
    );
    const a = db.prepare("SELECT * FROM accounts WHERE login=?").get(login);
    const derived = await derive(password, a?.salt ?? randomBytes(16));
    check(a, msg, 401);
    try {
      return {
        id: a.id,
        key: Buffer.from(open(derived, a.id, a.wrapped), "base64"),
        login,
      };
    } catch {
      check(false, msg, 401);
    }
  }
  async function rotate(s, previous, password) {
    await loginUser(s.login, previous);
    check(
      typeof password === "string" &&
        password.length >= 12 &&
        password.length <= 256,
      "Usa entre 12 y 256 caracteres.",
    );
    const salt = randomBytes(16),
      wrapped = seal(
        await derive(password, salt),
        s.id,
        s.key.toString("base64"),
      );
    db.prepare("UPDATE accounts SET salt=?, wrapped=? WHERE id=?").run(
      salt,
      wrapped,
      s.id,
    );
  }
  function plan(id) {
    const a = db
      .prepare("SELECT trial,paid,unlimited FROM accounts WHERE id=?")
      .get(id);
    return a.unlimited
      ? "Ilimitado"
      : a.paid > Date.now()
        ? "Anual"
        : a.trial > Date.now()
          ? "Prueba"
          : "Vencido";
  }
  function grant(payment, id) {
    atomic(() => {
      const result = db
        .prepare("INSERT OR IGNORE INTO receipts VALUES(?,?)")
        .run(payment, id);
      if (result.changes) {
        const a = db
          .prepare("SELECT paid,trial FROM accounts WHERE id=?")
          .get(id);
        const end = new Date(Math.max(Date.now(), a.paid, a.trial));
        end.setUTCFullYear(end.getUTCFullYear() + 1);
        db.prepare("UPDATE accounts SET paid=? WHERE id=?").run(+end, id);
      }
    });
  }
  const revision = (id) =>
    db.prepare("SELECT max(rev) AS rev FROM events WHERE account=?").get(id)
      .rev;
  function snapshot(s, fileId) {
    const data = Object.fromEntries(tables.map((t) => [t, new Map()]));
    const audit_log = [];
    let rev = 0;
    for (const row of db
      .prepare("SELECT rev,body FROM events WHERE account=? ORDER BY rev")
      .iterate(s.id)) {
      check(row.rev === ++rev, "Historial incompleto.", 500);
      const { time, batch } = open(s.key, s.id + ":" + rev, row.body);
      for (const [t, v] of batch) {
        if (t === "imported_audit") {
          audit_log.push({ ...v, id: "old-" + v.id });
          continue;
        }
        if (t === "files") {
          if (fileId === v.id) return v.content;
          delete v.content;
        }
        data[t].set(v.id, { ...v, created_at: v.created_at || time });
        audit_log.push({
          id: String(audit_log.length + 1),
          user: "admin",
          action: v.void_reason ? "Anulación" : "Guardado",
          table_name: t,
          record_id: v.id,
          date: time,
        });
      }
    }
    check(!fileId, "Archivo no disponible.", 404);
    const state = Object.fromEntries(
      tables.map((t) => [t, [...data[t].values()]]),
    );
    const { trial, paid } = db
      .prepare("SELECT trial,paid FROM accounts WHERE id=?")
      .get(s.id);
    return {
      ...state,
      audit_log: audit_log.reverse(),
      session: [
        {
          id: "admin",
          role: "Admin",
          revision: String(rev),
          plan: plan(s.id),
          expires: String(Math.max(trial, paid)),
        },
      ],
    };
  }
  async function save(s, rev, batch) {
    check(
      Array.isArray(batch) && batch.length > 0 && batch.length <= 30,
      "Operación inválida.",
    );
    for (const [table, v] of batch) {
      if (table === "clinical_notes" && v.void_reason)
        await loginUser(s.login, v.signature);
      delete v.signature;
      delete v.password;
      delete v.password_hash;
      delete v.created_at;
    }
    return atomic(() => {
      check(plan(s.id) !== "Vencido", "Acceso de escritura vencido.", 402);
      check(
        revision(s.id) === rev,
        "Hay cambios desde otro dispositivo. Conserva tu texto y vuelve a abrir la ficha antes de guardar.",
        409,
      );
      const d = snapshot(s);
      for (const [t, v] of batch) {
        check(
          t !== "imported_audit" &&
            tables.includes(t) &&
            typeof v.id === "string" &&
            v.id.length > 0,
          "Registro inválido.",
        );
        const rows = d[t],
          existing = rows.find((r) => r.id === v.id);
        check(!existing || mutable.has(t), "El registro es inmutable.");
        if (t === "users") {
          check(
            v.id === "admin",
            "Solo el titular de la cuenta tiene acceso web.",
          );
          v.role = "Admin";
          v.login = s.login;
        }
        if (t === "clinic") delete v.backup;
        if (
          !["users", "clinic", "templates", "services", "patients"].includes(t)
        ) {
          check(
            d.patients.some((p) => p.id === v.patient_id),
            "Paciente no encontrada.",
          );
          v.professional_id = "admin";
        }
        if (t === "patients") {
          check(
            typeof v.rut === "string" &&
              rut(v.rut) === v.rut &&
              v.rut &&
              v.names &&
              v.surnames &&
              v.birthdate,
            "Revisa los datos y el RUT.",
          );
          check(
            !rows.some((r) => r.id !== v.id && r.rut === v.rut),
            "RUT registrado.",
          );
        }
        if (t === "invoices")
          check(
            v.folio && +v.amount > 0 && !rows.some((r) => r.folio === v.folio),
            "Monto o folio inválido.",
          );
        if (t === "clinical_notes") {
          const prev = rows.find(
            (r) =>
              r.id === v.previous_version_id && r.patient_id === v.patient_id,
          );
          check(
            !v.previous_version_id ||
              (prev && !rows.some((r) => r.previous_version_id === prev.id)),
            "Versión anterior inválida.",
          );
          check(
            !v.void_reason || (prev && v.void_reason.trim()),
            "Falta motivo de anulación.",
          );
          v.version = (prev?.version ?? 0) + 1;
          v.created_by = "admin";
        }
        if (t === "scales_results")
          Object.assign(v, score(v.name, v.values, v.minute));
        if (t === "files")
          check(
            ["pdf", "jpg", "png"].includes(v.ext) &&
              v.content?.length <= 28000000,
            "Adjunto inválido.",
          );
        if (!existing) rows.push(v);
      }
      append(s, rev + 1, batch);
      return snapshot(s);
    });
  }
  function importData(s, rev, d) {
    return atomic(() => {
      check(plan(s.id) !== "Vencido", "Cuenta sin acceso de escritura.", 402);
      check(
        rev === 1 && revision(s.id) === 1,
        "Importa solo en una cuenta nueva. No se reemplazaron datos.",
        409,
      );
      check(
        d && Array.isArray(d.patients) && d.patients.length > 0,
        "La copia no contiene pacientes.",
      );
      const batch = [];
      const patients = new Set(d.patients.map((p) => p.id));
      const seen = new Set();
      for (const t of tables) {
        const rows = d[t === "imported_audit" ? "audit_log" : t];
        check(Array.isArray(rows), "Falta una tabla en la copia.");
        for (const v of rows) {
          check(
            typeof v.id === "string" && v.id && !seen.has(t + ":" + v.id),
            "Identificador repetido o inválido.",
          );
          seen.add(t + ":" + v.id);
          if (v.patient_id)
            check(
              patients.has(v.patient_id),
              "Falta una paciente referenciada.",
            );
          if (t === "patients")
            check(
              v.rut && rut(v.rut) === v.rut && v.names && v.surnames,
              "Revisa los RUT. La demostración no se puede importar.",
            );
          if (t === "files")
            check(
              v.content && ["pdf", "jpg", "png"].includes(v.ext),
              "Archivo incompleto.",
            );
          if (t === "users") {
            delete v.login;
            if (v.id === "admin") {
              v.login = s.login;
              v.role = "Admin";
            }
          }
          if (t === "clinic") {
            delete v.backup;
            delete v.certificate;
          }
          delete v.password;
          delete v.signature;
          delete v.password_hash;
          batch.push([t, v]);
        }
      }
      check(seen.has("users:admin"), "La copia no tiene titular.");
      append(s, 2, batch);
      return snapshot(s);
    });
  }
  let copying = false;
  async function daily(folder) {
    if (copying) return;
    mkdirSync(folder, { recursive: true, mode: 0o700 });
    const path = join(folder, new Date().toISOString().slice(0, 10) + ".db");
    if (existsSync(path)) return;
    copying = true;
    try {
      await backup(db, path + ".partial");
      renameSync(path + ".partial", path);
    } finally {
      copying = false;
    }
  }
  return {
    db,
    importData,
    register,
    loginUser,
    rotate,
    revision,
    snapshot,
    save,
    plan,
    grant,
    daily,
  };
}
