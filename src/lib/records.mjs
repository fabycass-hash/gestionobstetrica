import { rut } from "./calculators.ts";
import { score } from "./scales.ts";
export function check(ok, message, status = 400) {
  if (!ok) throw Object.assign(new Error(message), { status, public: true });
}
export const tables = [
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
export const initial = (login) => [
  ["users", { id: "admin", login, name: login, role: "Admin" }],
  [
    "services",
    { id: crypto.randomUUID(), name: "Control prenatal", price: "35000" },
  ],
  [
    "templates",
    {
      id: crypto.randomUUID(),
      name: "Laboratorio",
      kind: "Exámenes",
      text: "Hemograma\nOrina completa",
    },
  ],
  [
    "templates",
    {
      id: crypto.randomUUID(),
      name: "Control",
      kind: "SOAP",
      soap_s: "Motivo de consulta: ",
      soap_o: "Signos vitales: ",
      soap_a: "Evaluación: ",
      soap_p: "Seguimiento: ",
    },
  ],
];

export function validateBatch(s, d, batch) {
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
      check(v.id === "admin", "Solo el titular de la cuenta tiene acceso web.");
      v.role = "Admin";
      v.login = s.login;
    }
    if (t === "clinic") delete v.backup;
    if (!["users", "clinic", "templates", "services", "patients"].includes(t)) {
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
        (r) => r.id === v.previous_version_id && r.patient_id === v.patient_id,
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
        ["pdf", "jpg", "png"].includes(v.ext) && v.content?.length <= 28000000,
        "Adjunto inválido.",
      );
    if (!existing) rows.push(v);
  }
}
export function restoreBatch(s, d) {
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
      // SQLite serializes audit_log INTEGER PRIMARY KEY as a number.
      if (t === "imported_audit" && Number.isSafeInteger(v.id))
        v.id = String(v.id);
      check(
        typeof v.id === "string" && v.id && !seen.has(t + ":" + v.id),
        "Identificador repetido o inválido.",
      );
      seen.add(t + ":" + v.id);
      if (v.patient_id)
        check(patients.has(v.patient_id), "Falta una paciente referenciada.");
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

  return batch;
}
