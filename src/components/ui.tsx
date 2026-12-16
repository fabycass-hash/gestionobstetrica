import { SoapEditor } from "./RichText";
import { createContext, useContext, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { id, type DB, type Entry, type Row } from "../lib/db";
import { today } from "../lib/calculators";
export const Context = createContext<{
  db: DB;
  put: (...entries: Entry[]) => Promise<void>;
  go: (page: string, pid?: string, tab?: string) => void;
  edit: (p?: Row) => void;
  query: string;
  setQuery: (q: string) => void;
}>(null!);
export const useApp = () => useContext(Context);
export const full = (p?: Row) => (p ? p.names + " " + p.surnames : "");
export const money = (n: number | string) =>
  "$" + Number(n).toLocaleString("es-CL");
export const date = (s: string) =>
  s?.slice(0, 10).split("-").reverse().join("/");
export const options = (rows: Row[], patient = false) =>
  Object.fromEntries(
    rows.map((r) => [r.id, patient ? full(r) + " · " + r.rut : r.name]),
  );
export type Field = [
  string,
  string,
  (string | string[] | Record<string, string>)?,
  boolean?,
];
export const professional = (db: DB): Field => [
  "professional_id",
  "Profesional",
  options(
    db.users.filter((u) =>
      db.session[0].role === "Profesional"
        ? u.id === db.session[0].id
        : ["Admin", "Profesional"].includes(u.role),
    ),
  ),
];
export const patient = (db: DB): Field => [
  "patient_id",
  "Paciente",
  options(db.patients, true),
];
export function Modal({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  return (
    <div className="overlay">
      <section role="dialog" aria-label={title}>
        <header>
          <h2>{title}</h2>
          <button className="plain" aria-label="Cerrar" onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}
export type Values = Record<string, string>;
export function Form({
  fields,
  initial = {},
  submit,
  button = "Guardar",
  extra,
  change,
}: {
  fields: Field[];
  initial?: Values;
  submit: (r: Row) => Promise<void>;
  button?: string;
  extra?: (v: Values, set: (v: Values) => void) => ReactNode;
  change?: (key: string, v: Values) => Values;
}) {
  const [v, set] = useState<Values>(initial),
    [busy, wait] = useState(false),
    [err, error] = useState("");
  return (
    <form
      className="grid grid-cols-2 gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        wait(true);
        error("");
        try {
          await submit({ ...v, id: v.id || id() });
        } catch (e) {
          error(String(e));
        } finally {
          wait(false);
        }
      }}
    >
      {extra?.(v, set)}
      {fields.map(([key, label, t = "text", optional]) => {
        const props = {
          name: key,
          required: !optional,
          value: v[key] ?? "",
          onChange: (
            e: React.ChangeEvent<
              HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
            >,
          ) => {
            const next = { ...v, [key]: e.target.value };
            set(change?.(key, next) ?? next);
          },
        };
        return (
          <label
            key={key}
            className={
              t === "area" || key === "patient_id" ? "col-span-full" : ""
            }
          >
            {label}
            {t === "check" ? (
              <input
                type="checkbox"
                className="w-6"
                checked={v[key] === "Sí"}
                onChange={(e) =>
                  set({ ...v, [key]: e.target.checked ? "Sí" : "No" })
                }
              />
            ) : typeof t !== "string" ? (
              <select {...props}>
                <option value="">Seleccionar</option>
                {(Array.isArray(t)
                  ? t.map((x) => [x, x])
                  : Object.entries(t)
                ).map(([k, x]) => (
                  <option key={k} value={k}>
                    {x}
                  </option>
                ))}
              </select>
            ) : t === "area" ? (
              key.startsWith("soap_") ? (
                <SoapEditor
                  required={!optional}
                  value={v[key] || ""}
                  onValue={(value) => set({ ...v, [key]: value })}
                />
              ) : (
                <textarea rows={3} {...props} />
              )
            ) : (
              <input
                type={t === "decimal" ? "number" : t}
                min={t === "number" ? 1 : undefined}
                step={
                  t === "decimal" ? "any" : t === "number" ? "1" : undefined
                }
                max={key === "birthdate" || key === "fur" ? today() : undefined}
                {...props}
              />
            )}
          </label>
        );
      })}
      {err && (
        <p role="alert" className="col-span-full">
          {err}
        </p>
      )}
      <button disabled={busy} className="col-span-full">
        {busy ? "Guardando…" : button}
      </button>
    </form>
  );
}
