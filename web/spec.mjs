import test from "node:test";
import assert from "node:assert/strict";
import {
  copyFileSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  mkdirSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { store, DAY } from "./store.mjs";
import { server } from "./server.mjs";
const pass = randomBytes(24).toString("hex");
function setup(t) {
  const path = mkdtempSync(join(tmpdir(), "fr-spec-"));
  t.after(() => rmSync(path, { recursive: true, force: true }));
  return path;
}
const patient = [
  "patients",
  {
    id: "p",
    rut: "12345678-5",
    names: "Ficticia",
    surnames: "De Prueba",
    birthdate: "1993-07-23",
  },
];
test("persistencia, copia cifrada, restauración y separación de cuentas", async (t) => {
  const path = setup(t),
    account = "ejemplo.persona";
  const service = server(path);
  const a = await service.data.register(account, pass, "owner");
  const other = await service.data.register("otra", pass);
  assert.equal(service.data.plan(a.id), "Ilimitado");
  const d = await service.data.save(a, 1, [
    patient,
    ["files", { id: "f", ext: "jpg", content: "contenido", patient_id: "p" }],
  ]);
  assert.equal(d.files[0].content, undefined);
  assert.throws(() => service.data.snapshot(other, "f"));
  assert.deepEqual(service.data.snapshot(other).patients, []);
  await service.data.daily(join(path, "backup"));
  service.stop();
  const file = join(path, "backup", readdirSync(join(path, "backup"))[0]);
  assert.ok(!readFileSync(file).includes("Ficticia"));
  mkdirSync(join(path, "restore"));
  copyFileSync(file, join(path, "restore", "web.db"));
  for (const dest of [path, join(path, "restore")]) {
    const next = server(dest);
    await assert.rejects(next.data.loginUser(account, "incorrecta"));
    const restored = await next.data.loginUser(account, pass);
    assert.equal(next.data.snapshot(restored).patients[0].names, "Ficticia");
    assert.equal(next.data.snapshot(restored, "f"), "contenido");
    next.stop();
  }
});
test("72 horas, lectura posterior y pago idempotente", async (t) => {
  const s = store(setup(t));
  const a = await s.register("test", pass);
  assert.equal(s.plan(a.id), "Prueba");
  const trial = s.db.prepare("SELECT trial FROM accounts").get().trial;
  assert.ok(Math.abs(trial - Date.now() - 3 * DAY) < 5000);
  await s.save(a, 1, [patient]);
  s.db.exec("UPDATE accounts SET trial=1");
  assert.equal(s.plan(a.id), "Vencido");
  await assert.rejects(s.save(a, 2, [patient]), { status: 402 });
  assert.equal(s.snapshot(a).patients.length, 1);
  s.grant("recibo", a.id);
  const end = s.snapshot(a).session[0].expires;
  s.grant("recibo", a.id);
  assert.equal(s.snapshot(a).session[0].expires, end);
  assert.equal(s.plan(a.id), "Anual");
  s.db.close();
});
test("conflictos, versiones SOAP y transacciones", async (t) => {
  const s = store(setup(t));
  const a = await s.register("test", pass);
  const note = [
    "clinical_notes",
    { id: "n", patient_id: "p", soap_s: "Original" },
  ];
  await s.save(a, 1, [patient, note]);
  await assert.rejects(s.save(a, 1, [patient]), { status: 409 });
  await assert.rejects(s.save(a, 2, [["services", { id: "x" }], note]));
  assert.equal(s.snapshot(a).services.length, 1);
  const d = await s.save(a, 2, [
    [
      "clinical_notes",
      {
        ...note[1],
        id: "n2",
        previous_version_id: "n",
        soap_s: "Nueva versión",
      },
    ],
  ]);
  assert.equal(d.clinical_notes[0].soap_s, "Original");
  assert.equal(d.clinical_notes[1].version, 2);
  s.db.close();
});
test("importación única y cambio de contraseña sin pérdida", async (t) => {
  const s = store(setup(t));
  const a = await s.register("test", pass),
    b = await s.register("nuevo", pass);
  const d = await s.save(a, 1, [patient]);
  const restored = s.importData(b, 1, d);
  assert.equal(restored.patients[0].names, "Ficticia");
  assert.throws(() => s.importData(b, 2, d));
  const next = randomBytes(24).toString("hex");
  await s.rotate(b, pass, next);
  await assert.rejects(s.loginUser("nuevo", pass));
  assert.equal(
    s.snapshot(await s.loginUser("nuevo", next)).patients[0].rut,
    patient[1].rut,
  );
  s.db.close();
});
test("sesiones, origen y pagos sin configurar", async (t) => {
  const service = server(setup(t), { APP_ORIGIN: "https://prueba.invalid" });
  const http = service.app.listen(0, "127.0.0.1");
  await once(http, "listening");
  const url = "http://127.0.0.1:" + http.address().port + "/api/";
  try {
    assert.equal((await fetch(url + "updates")).status, 401);
    assert.equal(
      (
        await fetch(url + "updates", {
          headers: { origin: "https://otro.invalid" },
        })
      ).status,
      403,
    );
    const post = (path, body) =>
      fetch(url + path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
    assert.equal(
      (
        await post("access", {
          mode: "annual",
          login: "ejemplo",
          password: pass,
        })
      ).status,
      503,
    );
    assert.equal(
      (
        await post("access", {
          mode: "owner",
          login: "ejemplo",
          password: pass,
        })
      ).status,
      400,
    );
    const res = await post("access", {
      mode: "trial",
      login: "ejemplo",
      password: pass,
    });
    const { token } = await res.json();
    const headers = { authorization: "Bearer " + token };
    assert.equal((await fetch(url + "updates", { headers })).status, 200);
    await fetch(url + "logout", { method: "POST", headers });
    assert.equal((await fetch(url + "updates", { headers })).status, 401);
  } finally {
    http.close();
    service.stop();
  }
});
test("traslada auditoría numérica de SQLCipher, conserva versiones y rechaza duplicados", async (t) => {
  const s = store(setup(t));
  t.after(() => s.db.close());
  const a = await s.register("original", pass);
  const b = await s.register("destino", pass);
  const d = await s.save(a, 1, [
    patient,
    ["clinical_notes", { id: "n", patient_id: "p", soap_s: "Uno" }],
    [
      "clinical_notes",
      { id: "n2", patient_id: "p", previous_version_id: "n", soap_s: "Dos" },
    ],
  ]);
  d.audit_log = [
    {
      id: 1,
      action: "Guardado",
      record_id: "n",
      table_name: "clinical_notes",
      user: "admin",
      date: "2026-01-02",
    },
  ];
  assert.throws(() =>
    s.importData(b, 1, {
      ...d,
      audit_log: [...d.audit_log, { ...d.audit_log[0] }],
    }),
  );
  const restored = s.importData(b, 1, d);
  assert(
    restored.audit_log.some((r) => r.id === "old-1" && r.record_id === "n"),
  );
  assert.equal(restored.clinical_notes[1].previous_version_id, "n");
  assert.equal(restored.clinical_notes[1].version, 2);
});
test("el servidor no arranca con un volumen de migración vacío", (t) => {
  assert.throws(
    () => server(setup(t), { REQUIRE_EXISTING: "1" }),
    /Falta la base/,
  );
});
