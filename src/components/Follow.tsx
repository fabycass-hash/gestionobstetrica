import { useState } from "react";
import { date, type Field, type Values } from "./ui";
import type { Row } from "../lib/db";
import { diff, imc } from "../lib/calculators";
export const clinical: Field[] = [
  ["gpa", "G / P / A / C"],
  ["fum", "FUM", "date"],
  ["menarche", "Menarquia"],
  ["mac", "MAC"],
  ["medical", "Antecedentes personales"],
  ["surgical", "Quirúrgicos"],
  ["habits", "Hábitos"],
  ["violence", "Violencia"],
  ["mental", "Salud mental"],
  ["stature", "Talla (m)"],
  ["pulse", "FC"],
  ["presentation", "Presentación"],
  ["edema", "Edema"],
  ["protein", "Proteinuria"],
  ["auMin", "AU mínima de referencia (cm)"],
  ["auMax", "AU máxima de referencia (cm)"],
];
export const gyn: Field[] = [
  ["pap", "Fecha PAP", "date"],
  ["bethesda", "Bethesda"],
  ["papDue", "Vencimiento PAP", "date"],
  ["hpv", "VPH"],
  ["mammo", "Mamografía"],
  ["echo", "Eco transvaginal"],
  ["climacteric", "Climaterio"],
  ["sti", "ITS"],
];
export const checks = [
  "11–14 · Tamizaje",
  "20–24 · Morfológica",
  "24–28 · TTOG",
  "32–34 · Crecimiento",
  "36–38 · Control final",
];
export const optional = (fields: Field[]): Field[] =>
  fields.map(([k, l, t]) => [k, l, t, true]);
export const bmi = (v: Values) =>
  +v.weight > 0 && +v.stature > 0
    ? "IMC " + imc(+v.weight, +v.stature).toFixed(2)
    : "";
export function summary(v: Values) {
  return [...clinical, ...gyn]
    .filter(([k]) => v[k])
    .map(([k, l]) => l + ": " + v[k])
    .concat(bmi(v), ...checks.filter((_, i) => v["check" + i] === "Sí"))
    .filter(Boolean)
    .join(" · ");
}
export function Trends({ rows }: { rows: Row[] }) {
  const list = rows.slice().sort((a, b) => a.date.localeCompare(b.date));
  return (
    <section>
      <h3>Evolución prenatal</h3>
      <div className="grid grid-cols-2 gap-4 mt-3">
        {Object.entries({
          weight: "Peso (kg)",
          bp: "PA sistólica / diastólica",
          height: "Altura uterina (cm)",
          heart: "FCF (lpm)",
        }).map(([key, label]) => {
          const values = list.filter(
            (r) => r[key] && r[key].split("/").every((x) => isFinite(+x)),
          );
          const nums = values.flatMap((r) => r[key].split("/").map(Number));
          const min = Math.min(...nums),
            range = Math.max(...nums) - min || 1;
          return (
            <div key={key}>
              <b>{label}</b>
              {!nums.length ? (
                <p className="muted">Sin mediciones</p>
              ) : (
                <>
                  <svg
                    viewBox="0 0 260 90"
                    className="w-full bg-slate-50 rounded-lg"
                  >
                    {(key === "bp" ? [0, 1] : [0]).map((j) => {
                      const points = values
                        .filter((r) => r[key].split("/")[j])
                        .map((r) => [
                          10 +
                            (240 * diff(r.date, values[0].date)) /
                              (diff(values.at(-1)!.date, values[0].date) || 1),
                          78 - (66 * (+r[key].split("/")[j] - min)) / range,
                        ]);
                      return (
                        <g key={j} fill={j ? "#ae5234" : "#09665f"}>
                          <polyline
                            fill="none"
                            stroke={j ? "#ae5234" : "#09665f"}
                            strokeWidth="2"
                            points={points.join(" ")}
                          />
                          {points.map(([x, y], i) => (
                            <circle key={i} cx={x} cy={y} r={4} />
                          ))}
                        </g>
                      );
                    })}
                  </svg>
                  <details>
                    <summary>
                      {date(values.at(-1)!.date)} · {values.at(-1)![key]}
                    </summary>
                    {values.map((r) => (
                      <p key={r.id}>
                        {date(r.date)} · {r[key]}
                      </p>
                    ))}
                  </details>
                </>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
type Custom = { label: string; type: string; choices: string };
export const custom = (s?: string): Custom[] => JSON.parse(s || "[]");
export function Builder({ v, set }: { v: Values; set: (v: Values) => void }) {
  const [label, name] = useState(""),
    [type, kind] = useState("Texto corto"),
    [choices, options] = useState("");
  const rows = custom(v.schema);
  return (
    <div className="col-span-full grid gap-2">
      <h3>Campos adicionales</h3>
      {rows.map((r, i) => (
        <button
          key={i}
          type="button"
          className="ghost"
          onClick={() =>
            set({
              ...v,
              schema: JSON.stringify(rows.filter((_, j) => i !== j)),
            })
          }
        >
          {r.label} · {r.type} ×
        </button>
      ))}
      <input
        value={label}
        placeholder="Nombre del campo"
        onChange={(e) => name(e.target.value)}
      />
      <select value={type} onChange={(e) => kind(e.target.value)}>
        {[
          "Texto corto",
          "Texto largo",
          "Número",
          "Fecha",
          "Selección",
          "Casilla",
          "Escala",
        ].map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
      {type === "Selección" && (
        <input
          placeholder="Opciones separadas por coma"
          value={choices}
          onChange={(e) => options(e.target.value)}
        />
      )}
      <button
        className="ghost"
        type="button"
        onClick={() => {
          if (!label.trim() || (type === "Selección" && !choices.trim()))
            return;
          set({
            ...v,
            schema: JSON.stringify([...rows, { label, type, choices }]),
          });
          name("");
          options("");
        }}
      >
        Añadir campo
      </button>
    </div>
  );
}
export function customFields(schema: string): Field[] {
  return custom(schema).map(({ label, type, choices }, i) => [
    "extra" + i,
    label,
    type === "Selección"
      ? choices.split(",")
      : type === "Escala"
        ? Array.from({ length: 11 }, (_, i) => String(i))
        : type === "Casilla"
          ? "check"
          : type === "Fecha"
            ? "date"
            : type === "Número"
              ? "decimal"
              : type === "Texto largo"
                ? "area"
                : "text",
    true,
  ]);
}
