import { WebAccount } from "../components/WebAccount";
import { web } from "../lib/portal";
import { Transfer } from "../components/Transfer";
import { Builder } from "../components/Follow";
import { useState } from "react";
import { Form, Modal, useApp, type Field, money } from "../components/ui";
import type { Row } from "../lib/db";
export const soap: Field[] = [
  ["soap_s", "S · Subjetivo", "area"],
  ["soap_o", "O · Objetivo", "area"],
  ["soap_a", "A · Evaluación", "area"],
  ["soap_p", "P · Plan", "area"],
];
const groups: Record<string, [string, Field[]]> = {
  clinic: [
    "Clínica",
    [
      ["name", "Razón social"],
      ["rut", "RUT"],
      ["address", "Dirección"],
      ["backup", "Carpeta de respaldo (ruta absoluta)", "text", true],
      [
        "environment",
        "Ambiente SII (sin conexión)",
        ["Certificación", "Producción"],
        true,
      ],
      ["phone", "Teléfono"],
      [
        "certificate",
        "Referencia del certificado SII (sin claves)",
        "text",
        true,
      ],
    ],
  ],
  users: [
    "Profesionales",
    [
      ["name", "Nombre"],
      ["login", "Usuario"],
      ["role", "Permisos", ["Admin", "Profesional", "Recepción", "Lectura"]],
      ["specialty", "Especialidad", "text", true],
      ["rut", "RUT", "text", true],
      ["registration", "Registro", "text", true],
    ],
  ],
  services: [
    "Prestaciones",
    [
      ["name", "Prestación"],
      ["price", "Precio CLP", "number"],
    ],
  ],
  templates: [
    "Plantillas",
    [
      ["name", "Nombre"],
      ["kind", "Tipo", ["SOAP", "Exámenes", "Recetas"]],
    ],
  ],
};
export function Settings() {
  const { db, put } = useApp();
  const [target, edit] = useState<[string, Row?]>();
  const [kind, choose] = useState("");
  return (
    <>
      <section>
        <h2>Ayelen</h2>
        <p>FR Studio de Fabian R. Castro</p>
        <p className="muted">Versión 0.3.0 · Evaluación con datos ficticios</p>
      </section>
      {web ? <WebAccount /> : <Transfer />}
      {Object.entries(groups).map(([t, [title]]) => (
        <section key={t}>
          <header>
            <h2>{title}</h2>
            {!(web && t === "users") &&
              (t !== "clinic" || !db.clinic.length) && (
                <button
                  onClick={() => {
                    choose("");
                    edit([t]);
                  }}
                >
                  Agregar
                </button>
              )}
          </header>
          {db[t].map((r) => (
            <button
              className="line"
              key={r.id}
              onClick={() => {
                choose(r.kind);
                edit([t, r]);
              }}
            >
              {r.name}{" "}
              {r.role || r.kind || r.address || (r.price && money(r.price))}
              <span>Editar</span>
            </button>
          ))}
        </section>
      ))}
      <section>
        <h2>Auditoría</h2>
        <div className="overflow-auto max-h-80">
          {db.audit_log.map((r) => (
            <p className="my-2" key={r.id}>
              {r.date} UTC · {db.users.find((u) => u.id === r.user)?.name} ·{" "}
              {r.action} · {r.table_name} · {r.record_id}
            </p>
          ))}
        </div>
      </section>
      {target && (
        <Modal title={groups[target[0]][0]} close={() => edit(undefined)}>
          <Form
            extra={(v, set) =>
              target[0] === "clinic" ? (
                <label className="col-span-full">
                  Logo PNG o JPG (hasta 500 KB)
                  <input
                    type="file"
                    accept="image/png,image/jpeg"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      if (
                        file.size > 500000 ||
                        !["image/png", "image/jpeg"].includes(file.type)
                      )
                        return alert("Revisa tamaño y formato");
                      const reader = new FileReader();
                      reader.onload = () =>
                        set({ ...v, logo: String(reader.result) });
                      reader.readAsDataURL(file);
                    }}
                  />
                </label>
              ) : (
                target[0] === "templates" &&
                kind === "SOAP" && <Builder v={v} set={set} />
              )
            }
            initial={target[1]}
            fields={[
              ...groups[target[0]][1].filter(
                ([k]) =>
                  !(target[1] && k === "login") &&
                  !(web && ["backup", "role"].includes(k)),
              ),
              ...(target[0] === "users" && !target[1]
                ? [
                    [
                      "password",
                      "Contraseña (mínimo 12 caracteres)",
                      "password",
                    ] as Field,
                  ]
                : []),
              ...(target[0] !== "templates"
                ? []
                : kind === "SOAP"
                  ? soap
                  : [["text", "Contenido", "area"] as Field]),
            ]}
            change={(k, v) => {
              if (k === "kind") choose(v.kind);
              return v;
            }}
            submit={async (v) => {
              await put([target[0], v]);
              edit(undefined);
            }}
          />
        </Modal>
      )}
    </>
  );
}
