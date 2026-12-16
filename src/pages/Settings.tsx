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
      ["role", "Especialidad"],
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
      {Object.entries(groups).map(([t, [title]]) => (
        <section key={t}>
          <header>
            <h2>{title}</h2>
            {(t !== "clinic" || !db.clinic.length) && (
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
      {target && (
        <Modal title={groups[target[0]][0]} close={() => edit(undefined)}>
          <Form
            initial={target[1]}
            fields={[
              ...groups[target[0]][1],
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
