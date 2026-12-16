import { download } from "../lib/db";
import { useState } from "react";
import {
  useApp,
  Modal,
  Form,
  options,
  patient,
  professional,
  full,
  date,
  type Field,
} from "../components/ui";
import { today } from "../lib/calculators";
import type { Row } from "../lib/db";
import { description, pdf } from "../lib/pdf";
export const types: Record<string, string> = {
  exams: "Orden de exámenes",
  prescriptions: "Receta",
  invoices: "Boleta exenta",
};
export function Orders({ billing = false }: { billing?: boolean }) {
  const { db } = useApp();
  const [month, choose] = useState(today().slice(0, 7));
  function book() {
    const cell = (x: string) =>
      '"' +
      String(x || "")
        .replace(/^([=+@\-\t\r])/, "'$1")
        .replaceAll('"', '""') +
      '"';
    const lines = [
      ["Folio", "Fecha", "RUT", "Prestación", "Monto", "Medio de pago"],
      ...db.invoices
        .filter((r) => r.date.startsWith(month))
        .map((r) => [r.folio, r.date, r.rut, r.service, r.amount, r.payment]),
    ];
    download(
      new TextEncoder().encode(
        "\uFEFF" + lines.map((row) => row.map(cell).join(";")).join("\r\n"),
      ),
      "csv",
    ).catch(alert);
  }
  const [item, edit] = useState("");
  const tables = billing ? ["invoices"] : ["exams", "prescriptions"];
  const rows = tables
    .flatMap((t) => db[t].map((r) => ({ t, r })))
    .sort((a, b) => b.r.created_at.localeCompare(a.r.created_at));
  return (
    <>
      <header>
        {tables.map((t) => (
          <button key={t} onClick={() => edit(t)}>
            + {types[t]}
          </button>
        ))}
      </header>
      {billing && (
        <div>
          <header>
            <input
              className="max-w-52"
              type="month"
              value={month}
              onChange={(e) => choose(e.target.value)}
            />
            <button className="ghost" onClick={book}>
              Libro mensual · CSV para Excel
            </button>
          </header>
          <p>Boletas locales sin validez tributaria. Sin conexión al SII.</p>
        </div>
      )}
      {!rows.length && <section>Aún no hay documentos.</section>}
      {rows.map(({ r, t }) => (
        <section key={r.id}>
          <header>
            <h3>
              {types[t]} ·{" "}
              {full(db.patients.find((p) => p.id === r.patient_id))}
            </h3>
            <button onClick={() => pdf(db, r, types[t]).catch(alert)}>
              PDF
            </button>
          </header>
          {date(r.date)}
          <p className="whitespace-pre-wrap">{description(r)}</p>
        </section>
      ))}
      {item && <Order table={item} close={() => edit("")} />}
    </>
  );
}
export function Order({
  table,
  close,
  pid,
}: {
  table: string;
  close: () => void;
  pid?: string;
}) {
  const { db, put } = useApp(),
    bill = table === "invoices",
    rx = table === "prescriptions";
  const templates = db.templates.filter(
    (t) => t.kind === (rx ? "Recetas" : "Exámenes"),
  );
  const fields: Field[] = [
    ...(pid ? [] : [patient(db)]),
    professional(db),
    ["date", "Fecha", "date"],
  ];
  if (bill)
    fields.push(
      ["service_id", "Prestación", options(db.services)],
      ["amount", "Monto CLP", "number"],
      [
        "payment",
        "Medio de pago",
        ["Efectivo", "Transferencia", "Débito", "Crédito"],
      ],
      ["folio", "Folio local"],
    );
  else {
    fields.push(
      ["cie", "Código CIE-10"],
      ["template", "Plantilla", options(templates), true],
    );
    if (rx)
      fields.push(
        ["dose", "Dosis"],
        ["route", "Vía"],
        ["frequency", "Frecuencia"],
        ["duration", "Duración"],
      );
    fields.push([
      "text",
      rx ? "Indicaciones" : "Exámenes solicitados",
      "area",
      rx,
    ]);
  }
  return (
    <Modal title={types[table]} close={close}>
      {bill && (
        <p>
          Sin validez tributaria. Configura las prestaciones en Configuración.
        </p>
      )}
      <Form
        initial={{
          date: today(),
          patient_id: pid || "",
          professional_id:
            db.session[0].role === "Recepción"
              ? db.users[0].id
              : db.session[0].id,
        }}
        fields={fields}
        extra={(v, set) =>
          bill ? null : !rx ? (
            <div className="col-span-full flex flex-wrap gap-2">
              {templates.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className="ghost"
                  onClick={() =>
                    set({
                      ...v,
                      text: [v.text, t.text].filter(Boolean).join("\n"),
                    })
                  }
                >
                  + {t.name}
                </button>
              ))}
            </div>
          ) : (
            <label className="col-span-full">
              Buscar o escribir medicamento
              <input
                required
                list="meds"
                value={v.drug || ""}
                onChange={(e) => set({ ...v, drug: e.target.value })}
              />
              {/(isotretino[ií]na|talidomida|acitretina|ribavirina)/i.test(
                v.drug || "",
              ) && (
                <p role="alert">
                  Riesgo grave en embarazo. Revisa contraindicaciones antes de
                  emitir.
                </p>
              )}
              <p className="muted">
                Alertas parciales. Verifica siempre embarazo, alergias y ficha
                técnica.
              </p>
              <datalist id="meds">
                {Array.from(
                  new Set([
                    "Ácido fólico",
                    "Paracetamol",
                    "Sulfato ferroso",
                    "Calcio",
                    "Vitamina D",
                    ...db.prescriptions.map((r) => r.drug),
                  ]),
                ).map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </datalist>
            </label>
          )
        }
        change={(k, v) => {
          if (k === "template")
            return {
              ...v,
              text: templates.find((t) => t.id === v.template)?.text || "",
            };
          if (k === "service_id") {
            const s = db.services.find((s) => s.id === v.service_id);
            return { ...v, amount: s?.price || "", service: s?.name || "" };
          }
          return v;
        }}
        submit={async (r) => {
          if (!bill && !/^[A-Z]\d{2}(\.[A-Z0-9]{1,2})?$/i.test(r.cie.trim()))
            throw Error("Revisa el formato del código CIE-10");
          await put([
            table,
            {
              ...r,
              rut: db.patients.find((p) => p.id === r.patient_id)?.rut,
              ...(bill ? { caf: null, sii_response: null } : {}),
            },
          ]);
          close();
        }}
      />
    </Modal>
  );
}
