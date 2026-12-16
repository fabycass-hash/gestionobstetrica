import { invoke } from "@tauri-apps/api/core";
import { add, today } from "./calculators";
export type Row = Record<string, string> & { id: string };
export type DB = Record<string, Row[]>;
export type Entry = [string, Record<string, unknown>];
export const id = () => crypto.randomUUID();
export const save = (batch: Entry[]) => invoke<DB>("save", { batch });
export const close = () => invoke("lock");
export async function unlock(password: string, demo: boolean) {
  const db = await invoke<DB>("unlock", { password, demo });
  if (db.users.length) return db;
  const user: Entry = [
    "users",
    {
      id: id(),
      name: demo ? "Profesional Demo" : "Profesional local",
      role: "Obstetricia",
    },
  ];
  const seed: Entry[] = [
    user,
    ["services", { id: id(), name: "Control prenatal", price: "35000" }],
    [
      "templates",
      {
        id: id(),
        name: "Control de rutina",
        kind: "SOAP",
        soap_s: "Motivo de consulta: ",
        soap_o: "Signos vitales: ",
        soap_a: "Evaluación: ",
        soap_p: "Indicaciones y seguimiento: ",
      },
    ],
    [
      "templates",
      {
        id: id(),
        name: "Laboratorio",
        kind: "Exámenes",
        text: "Hemograma\nOrina completa",
      },
    ],
  ];
  if (demo) {
    const day = today();
    ["Alba", "Luna", "Sol"].forEach((names, i) => {
      const patient_id = id(),
        professional_id = user[1].id;
      seed.push(
        [
          "patients",
          {
            id: patient_id,
            names,
            surnames: "Ejemplo " + (i + 1),
            rut: "DEMO-00" + (i + 1),
            birthdate: ["1996-05-10", "1992-02-15", "1988-03-13"][i],
            prevision: "Fonasa",
          },
        ],
        [
          i === 2 ? "gyne_controls" : "prenatal_controls",
          {
            id: id(),
            patient_id,
            professional_id,
            date: add(day, -14),
            fur: i === 2 ? "" : add(day, i ? -224 : -196),
            gestation: i === 1 ? "Gemelar" : "Única",
            text: "Control de ejemplo",
            next_date: add(day, i === 1 ? -1 : 7),
          },
        ],
        [
          "appointments",
          {
            id: id(),
            patient_id,
            professional_id,
            date: day + "T" + ["09:00", "11:30", "15:00"][i],
            duration: "30",
            type: ["Control prenatal", "Ecografía", "Control ginecológico"][i],
            status: i === 2 ? "Pendiente" : "Confirmada",
          },
        ],
      );
    });
  }
  return save(seed);
}
export async function download(bytes: Uint8Array, ext: string) {
  if (!confirm("Se guardará una copia sin cifrar en Descargas. ¿Continuar?"))
    return;
  const name = await invoke("export_file", { bytes: Array.from(bytes), ext });
  alert("Guardado en Descargas: " + name);
}
export interface EmisorDTE {
  proveedor: "LibreDTE" | "Bsale";
  emitir: (invoice: Row, referenciaCertificado: string) => Promise<string>;
}
