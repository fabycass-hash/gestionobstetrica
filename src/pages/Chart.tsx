import { RichText } from "../components/RichText";
import { invoke } from "@tauri-apps/api/core";
import {
  clinical,
  gyn,
  optional,
  checks,
  bmi,
  summary,
  Trends,
  customFields,
} from "../components/Follow";
import { risks } from "../lib/clinical";
import { useState } from "react";
import { age, fur, today } from "../lib/calculators";
import { scales, score, maxItem, type Scale } from "../lib/scales";
import { download, id, type Row, type Entry } from "../lib/db";
import { description, pdf } from "../lib/pdf";
import {
  Form,
  Modal,
  useApp,
  professional,
  options,
  full,
  date,
  type Field,
} from "../components/ui";
import { Avatar, latest } from "./Patients";
import { soap } from "./Settings";
import { types, Order } from "./Orders";
const tabs: Record<string, string> = {
  clinical_notes: "Resumen",
  prenatal_controls: "Prenatal",
  gyne_controls: "Gineco",
  exams: "Exámenes",
  prescriptions: "Recetas",
  scales_results: "Escalas",
  files: "Archivos",
  invoices: "Facturación",
};
const actions: Record<string, string> = {
  ...types,
  clinical_notes: "Nota SOAP",
  prenatal_controls: "Control prenatal",
  gyne_controls: "Control ginecológico",
  scales_results: "Aplicar escala",
  files: "Adjuntar archivo",
};
type Props = { pid: string; close: () => void };
const anchors: Partial<Record<Scale, string[][]>> = {
  Apgar: [
    ["Azul o pálido", "Extremidades azules", "Rosado"],
    ["Ausente", "Menos de 100", "100 o más"],
    ["Nula", "Mueca", "Respuesta vigorosa"],
    ["Flácido", "Flexión", "Activo"],
    ["Ausente", "Débil", "Fuerte"],
  ],
  Bishop: [
    ["Cerrado", "1–2 cm", "3–4 cm", "5 cm o más"],
    ["0–30 %", "40–50 %", "60–70 %", "80 % o más"],
    ["−3", "−2", "−1 o 0", "+1 o +2"],
    ["Firme", "Media", "Blanda"],
    ["Posterior", "Media", "Anterior"],
  ],
};
function Scoring({ pid, close }: Props) {
  const { db, put } = useApp();
  const [name, select] = useState<Scale>("Apgar");
  const minutes = name === "Apgar" ? [1, 5] : [0];
  const fields: Field[] = [professional(db), ["date", "Fecha", "date"]];
  for (const m of minutes)
    scales[name].forEach((item, i) =>
      fields.push([
        m + "_" + i,
        (m ? m + " min · " : "") + item,
        Object.fromEntries(
          Array.from({ length: maxItem(name, i) + 1 }, (_, j) => [
            String(j),
            [j, anchors[name]?.[i]?.[j]]
              .filter((x) => x !== undefined)
              .join(" · "),
          ]),
        ),
      ]),
    );
  return (
    <Modal close={close} title="Escalas">
      <select
        className="mb-4"
        value={name}
        onChange={(e) => select(e.target.value as Scale)}
      >
        {Object.keys(scales).map((k) => (
          <option key={k}>{k}</option>
        ))}
      </select>
      {name === "Edimburgo EPDS" && (
        <p>
          Últimos 7 días. Ingresa puntajes ya codificados del cuestionario
          validado, no el orden de las respuestas.
        </p>
      )}
      <Form
        key={name}
        fields={fields}
        initial={{ date: today(), professional_id: db.session[0].id }}
        submit={async (v) => {
          const rows: Entry[] = minutes.map((minute) => {
            const values = scales[name].map((_, i) =>
              Number(v[minute + "_" + i]),
            );
            return [
              "scales_results",
              {
                id: id(),
                patient_id: pid,
                professional_id: v.professional_id,
                date: v.date,
                name,
                minute,
                values,
                ...score(name, values, minute),
              },
            ];
          });
          await put(...rows);
          close();
        }}
      />
    </Modal>
  );
}
function Attachment({ pid, close }: Props) {
  const { put } = useApp();
  return (
    <Modal title="Adjuntar PDF, JPG o PNG · máximo 20 MB" close={close}>
      <input
        type="file"
        accept="application/pdf,image/jpeg,image/png"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          const ext = (
            {
              "application/pdf": "pdf",
              "image/jpeg": "jpg",
              "image/png": "png",
            } as Record<string, string>
          )[f.type];
          if (!ext || f.size > 20 * 1024 * 1024)
            return alert("Formato o tamaño no permitido.");
          const reader = new FileReader();
          reader.onload = () =>
            put([
              "files",
              {
                id: id(),
                patient_id: pid,
                name: f.name,
                ext,
                content: reader.result,
                date: today(),
              },
            ])
              .then(close)
              .catch(alert);
          reader.readAsDataURL(f);
        }}
      />
    </Modal>
  );
}
function Editor({
  pid,
  table,
  base,
  close,
}: { table: string; base?: Row } & Props) {
  const { db, put } = useApp();
  const [schema, configure] = useState(base?.schema || "");
  if (types[table]) return <Order table={table} pid={pid} close={close} />;
  if (table === "scales_results") return <Scoring pid={pid} close={close} />;
  if (table === "files") return <Attachment pid={pid} close={close} />;
  const note = table === "clinical_notes",
    templates = db.templates.filter((t) => t.kind === "SOAP");
  const prev = latest(db, pid);
  const initial: Record<string, string> = {
    patient_id: pid,
    date: today(),
    professional_id: db.session[0].id,
    created_by: db.session[0].id,
  };
  let fields: Field[] = [
    professional(db),
    ["date", "Fecha del control", "date"],
  ];
  if (note) {
    fields = [
      [
        "created_by",
        "Profesional",
        options(db.users.filter((u) => u.id === db.session[0].id)),
      ],
      ["template", "Plantilla", options(templates), true],
      ...soap,
      ...customFields(schema),
    ];
    if (base?.version) {
      for (const [k] of soap) initial[k] = base[k];
      initial.previous_version_id = base.id;
      initial.schema = schema;
      for (const [k] of customFields(schema)) initial[k] = base[k];
    } else if (base) initial.soap_o = date(base.date) + " · " + base.text;
  } else {
    if (table === "prenatal_controls") {
      checks.forEach((_, i) => {
        initial["check" + i] = prev?.["check" + i] || "No";
      });
      initial.fur = prev?.fur || "";
      initial.gestation = prev?.gestation || "Única";
      fields.push(
        ["fur", "FUR", "date"],
        [
          "gestation",
          "Gestación",
          ["Única", "Gemelar", "Múltiple", "Finalizada"],
        ],
        ["weight", "Peso (kg)", "text", true],
        ["bp", "Presión arterial", "text", true],
        ["height", "Altura uterina (cm)", "text", true],
        ...optional(clinical),
        ...checks.map((l, i): Field => ["check" + i, l, "check", true]),
        ["heart", "Frecuencia cardíaca fetal", "text", true],
      );
    } else
      fields.push(
        ...optional(gyn),
        ...optional(clinical.slice(0, 11)),
        ["weight", "Peso (kg)", "text", true],
        ["bp", "Presión arterial", "text", true],
        ["reason", "Motivo de consulta"],
        ["cycle", "Ciclo menstrual", "text", true],
        ["method", "Anticoncepción", "text", true],
      );
    fields.push(
      ["text", "Evolución e indicaciones", "area"],
      ["next_date", "Próximo control", "date", true],
    );
  }
  return (
    <Modal
      title={base?.version ? "Nueva versión SOAP" : actions[table]}
      close={close}
    >
      <Form
        fields={fields}
        extra={(v) => (
          <div className="col-span-full">
            <b>{bmi(v)}</b>
            {risks(v).map((x) => (
              <p key={x} role="alert">
                {x}
              </p>
            ))}
          </div>
        )}
        initial={initial}
        change={(k, v) => {
          if (k === "template") {
            const t = templates.find((t) => t.id === v.template);
            configure(t?.schema || "");
            v.schema = t?.schema || "";
            if (t) for (const [key] of soap) v[key] = t[key];
          }
          return v;
        }}
        submit={async (v) => {
          if (
            v.date > today() ||
            v.fur > v.date ||
            (v.next_date && v.next_date <= v.date)
          )
            throw Error("Revisa las fechas del control.");
          for (const k of [
            "weight",
            "stature",
            "height",
            "heart",
            "pulse",
            "auMin",
            "auMax",
          ])
            if (v[k] && !(+v[k] > 0))
              throw Error("Revisa los valores numéricos. Usa punto decimal.");
          if (v.bp && !/^\d{2,3}\/\d{2,3}$/.test(v.bp))
            throw Error("Escribe PA como 120/80");
          await put([table, v]);
          close();
        }}
      />
    </Modal>
  );
}
export function Chart({ pid, initial }: { pid: string; initial: string }) {
  const { db, edit, go, put } = useApp();
  const [cancel, voidNote] = useState<Row>();
  const p = db.patients.find((p) => p.id === pid)!;
  const [tab, select] = useState(initial || "clinical_notes");
  const [editor, show] = useState<{ table: string; base?: Row }>();
  const last = latest(db, pid),
    eg = last?.fur && last.gestation !== "Finalizada" ? fur(last.fur) : null;
  const history = Object.keys(tabs)
    .flatMap((t) =>
      db[t].filter((r) => r.patient_id === pid).map((r) => ({ t, r })),
    )
    .reverse()
    .sort(
      (a, b) =>
        (b.r.date || b.r.created_at).localeCompare(
          a.r.date || a.r.created_at,
        ) || b.r.created_at.localeCompare(a.r.created_at),
    );
  const rows = history.filter(({ t }) => tab === "clinical_notes" || tab === t);
  return (
    <>
      <section>
        <header>
          <Avatar p={p} />
          <div className="flex-1">
            <h2>{full(p)}</h2>
            {p.rut} · {age(p.birthdate)} años · {p.prevision} ·{" "}
            {p.blood_type || "Grupo sin registrar"}
          </div>
          <button
            className="ghost"
            onClick={() =>
              pdf(
                db,
                {
                  id: "chart",
                  patient_id: pid,
                  date: today(),
                  professional_id: db.session[0].id,
                  text: [
                    "Alergias: " + (p.allergies || "Sin registrar"),
                    p.history,
                    ...history.map(({ t, r }) =>
                      [
                        date(r.date || r.created_at),
                        actions[t],
                        r.version ? "v" + r.version : "",
                        r.cie,
                        r.reason,
                        r.method,
                        r.cycle,
                        r.gestation,
                        r.fur && "FUR " + date(r.fur),
                        r.weight && r.weight + " kg",
                        r.bp && "PA " + r.bp,
                        r.heart && "FCF " + r.heart,
                        r.height && "AU " + r.height,
                        db.users.find(
                          (u) => u.id === (r.created_by || r.professional_id),
                        )?.name,
                        summary(r),
                        ...soap
                          .concat(customFields(r.schema))
                          .map(([k, l]) => (r[k] ? l + ": " + r[k] : "")),
                        description(r),
                        r.next_date,
                      ]
                        .filter(Boolean)
                        .join(" · "),
                    ),
                  ].join("\n\n"),
                },
                "Ficha clínica",
              ).catch(alert)
            }
          >
            PDF
          </button>
          <button className="ghost write" onClick={() => edit(p)}>
            Editar datos
          </button>
        </header>
        <p>
          {[date(p.birthdate), p.phone, p.email].filter(Boolean).join(" · ")}
        </p>
        <p>
          {[p.address, p.emergency, p.plan, p.history]
            .filter(Boolean)
            .join(" · ")}
        </p>
        <p className="mt-2 roja">
          <b>Alergias:</b> {p.allergies || "Sin registrar"}
        </p>
        {eg && (
          <div className="result">
            <progress max="280" value={eg.total} />
            {last.gestation} · {eg.weeks} sem + {eg.days} d · FPP {date(eg.fpp)}{" "}
            · FUR {date(last.fur)}
          </div>
        )}
      </section>
      <div className="flex flex-wrap gap-1">
        {Object.entries(tabs)
          .filter(([k]) => k !== "invoices" || db.session[0].role === "Admin")
          .map(([k, v]) => (
            <button
              className={tab === k ? "" : "ghost"}
              key={k}
              onClick={() => select(k)}
            >
              {v}
            </button>
          ))}
      </div>
      <header>
        <h2>{tab === "clinical_notes" ? "Historia clínica" : tabs[tab]}</h2>
        <button onClick={() => show({ table: tab })}>+ {actions[tab]}</button>
      </header>
      {tab === "prenatal_controls" && <Trends rows={rows.map((x) => x.r)} />}
      {cancel && (
        <Modal
          title="Anular nota sin eliminar el original"
          close={() => voidNote(undefined)}
        >
          <Form
            fields={[
              ["void_reason", "Motivo", "area"],
              ["signature", "Firmar con tu contraseña", "password"],
            ]}
            submit={async (v) => {
              await put([
                "clinical_notes",
                {
                  ...v,
                  previous_version_id: cancel.id,
                  patient_id: pid,
                  date: today(),
                  soap_s: "Anulación",
                  soap_o: "—",
                  soap_a: v.void_reason,
                  soap_p: "—",
                },
              ]);
              voidNote(undefined);
            }}
          />
        </Modal>
      )}
      {!rows.length && <section>Sin registros.</section>}
      {rows.map(({ t, r }) => (
        <section key={r.id}>
          <header>
            <h3>
              {actions[t]} {r.version && "· v" + r.version}
            </h3>
            <time>
              {date(
                r.date ||
                  new Date(
                    r.created_at.replace(" ", "T") + "Z",
                  ).toLocaleDateString("sv-SE"),
              )}
            </time>
          </header>
          <p className="muted">
            {
              db.users.find((u) => u.id === (r.created_by || r.professional_id))
                ?.name
            }
          </p>
          <p>{summary(r)}</p>
          {risks(r).map((x) => (
            <p role="alert" key={x}>
              {x}
            </p>
          ))}
          {t === "exams" && (
            <select
              disabled={db.session[0].role === "Lectura"}
              value={
                db.exam_states.filter((x) => x.exam === r.id).at(-1)?.status ||
                "Pendiente"
              }
              onChange={(e) =>
                put([
                  "exam_states",
                  {
                    id: id(),
                    patient_id: pid,
                    exam: r.id,
                    status: e.target.value,
                  },
                ]).catch(alert)
              }
            >
              <option>Pendiente</option>
              <option>Realizado</option>
              <option>Revisado</option>
            </select>
          )}
          {r.version ? (
            <>
              {soap.concat(customFields(r.schema)).map(([k, label]) => (
                <p className="my-2 whitespace-pre-wrap" key={k}>
                  <b>{label}</b> · <RichText value={r[k]} />
                </p>
              ))}
              {r.void_reason && (
                <p role="alert">Anulación firmada · {r.void_reason}</p>
              )}
              {!r.void_reason &&
                !db.clinical_notes.some(
                  (n) => n.previous_version_id === r.id,
                ) && (
                  <>
                    <button className="ghost write" onClick={() => voidNote(r)}>
                      Anular
                    </button>
                    <button
                      className="ghost write"
                      onClick={() => show({ table: t, base: r })}
                    >
                      Nueva versión
                    </button>
                  </>
                )}
            </>
          ) : (
            <>
              <p>
                {[
                  r.reason,
                  r.cycle,
                  r.method,
                  r.fur && "FUR " + date(r.fur),
                  r.gestation,
                  r.weight && r.weight + " kg",
                  r.bp && "PA " + r.bp,
                  r.height && "AU " + r.height,
                  r.heart && "FCF " + r.heart,
                  r.cie,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              <p className="my-2 whitespace-pre-wrap">{description(r)}</p>
              {r.next_date && <b>Próximo control: {date(r.next_date)}</b>}
              {types[t] && (
                <button
                  className="ghost"
                  onClick={() => pdf(db, r, types[t]).catch(alert)}
                >
                  Guardar PDF
                </button>
              )}
              {t === "scales_results" && (
                <button
                  className="ghost write"
                  onClick={() => show({ table: "clinical_notes", base: r })}
                >
                  Usar en SOAP
                </button>
              )}
              {t === "files" && (
                <button
                  onClick={() =>
                    invoke<string>("attachment", { id: r.id })
                      .then((data) =>
                        download(
                          Uint8Array.from(atob(data.split(",")[1]), (c) =>
                            c.charCodeAt(0),
                          ),
                          r.ext,
                        ),
                      )
                      .catch(alert)
                  }
                >
                  Exportar
                </button>
              )}
            </>
          )}
        </section>
      ))}
      <button className="ghost" onClick={() => go("Pacientes")}>
        Volver a pacientes
      </button>
      {editor && <Editor pid={pid} {...editor} close={() => show(undefined)} />}
    </>
  );
}
