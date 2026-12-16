import { useState } from "react";
import { Calculator, PanelRightClose } from "lucide-react";
import {
  fur,
  fiv,
  naegele,
  eco,
  today,
  beta,
  ila,
  discordance,
  imc,
} from "../lib/calculators";
const modes = {
  "Edad por FUR": ["FUR", "Fecha de evaluación"],
  "Transferencia FIV": [
    "Transferencia",
    "Fecha de evaluación",
    "Día del embrión",
  ],
  Ecografía: [
    "FUR",
    "Fecha de evaluación",
    "Fecha de ecografía",
    "Semanas",
    "Días",
  ],
  "Beta-hCG": ["Valor inicial", "Valor a las 48 h"],
  "Líquido amniótico": [
    "Q1 (cm)",
    "Q2 (cm)",
    "Q3 (cm)",
    "Q4 (cm)",
    "Pozo mayor (cm)",
  ],
  "Discordancia gemelar": ["Peso A (g)", "Peso B (g)"],
  IMC: ["Peso (kg)", "Talla (m)"],
};
function result(i: number, v: string[]) {
  if (v.some((x) => !x))
    return <p>Completa los campos para ver el resultado.</p>;
  const [a, b, c, d, e] = v.map(Number);
  if (i < 3) {
    if (
      v[0] > v[1] ||
      (i === 2 &&
        (v[2] > v[1] ||
          e > 6 ||
          !Number.isInteger(e + d) ||
          !Number.isInteger(d)))
    )
      return <p role="alert">Revisa fechas y edad gestacional.</p>;
    const r =
      i === 0
        ? fur(v[0], v[1])
        : i === 1
          ? fiv(v[0], c as 3 | 5, v[1])
          : eco(v[0], v[2], d * 7 + e, v[1]);
    return (
      <>
        Edad gestacional
        <h2>
          {r.weeks} sem + {r.days} d
        </h2>
        <progress value={r.total} max={280} />
        <p>FPP · {r.fpp}</p>
        {i === 0 && <p>Naegele · {naegele(v[0])}</p>}
        {i === 2 &&
          ("corrected" in r && r.corrected
            ? "Corregida por eco"
            : "Se mantiene FUR")}
      </>
    );
  }
  if (v.some((x) => +x < 0) || (i !== 4 && (!a || (!b && i !== 3))))
    return "Revisa los valores.";
  if (i === 3) {
    const r = beta(a, b);
    return (
      <>
        <h2>{r.percent.toFixed(1)} %</h2>Duplicación:{" "}
        {r.doubling ? r.doubling.toFixed(1) + " h" : "sin aumento"}
        {r.alert && (
          <p className="amarilla">
            Aumento menor al esperado. Considerar control o ecografía.
          </p>
        )}
      </>
    );
  }
  if (i === 4) {
    const r = ila(a, b, c, d, e);
    return (
      <>
        ILA {r.total.toFixed(2)} cm · {r.result}
        <p>
          Pozo mayor{" "}
          {r.normal
            ? "normal"
            : e < 2
              ? "bajo (oligohidramnios)"
              : "alto (polihidramnios)"}
        </p>
      </>
    );
  }
  if (i === 5) {
    const r = discordance(a, b);
    return (
      <h2 className={r.level}>
        {r.percent.toFixed(1)} % · {r.level}
      </h2>
    );
  }
  return <h2>{imc(a, b).toFixed(2)} kg/m²</h2>;
}
export default function Panel({ toggle }: { toggle: () => void }) {
  const [i, mode] = useState(0),
    [v, set] = useState<Record<string, string>>({});
  const fields = Object.values(modes)[i];
  const values = fields.map(
    (k) =>
      v[k] ??
      (k === "Fecha de evaluación"
        ? today()
        : k === "Día del embrión"
          ? "5"
          : ""),
  );
  return (
    <aside>
      <header>
        <h3 className="flex gap-2">
          <Calculator /> Calculadora
        </h3>
        <button className="plain" title="Ocultar calculadora" onClick={toggle}>
          <PanelRightClose />
        </button>
      </header>
      <select
        aria-label="Cálculo"
        value={i}
        onChange={(e) => mode(+e.target.value)}
      >
        {Object.keys(modes).map((m, j) => (
          <option key={m} value={j}>
            {m}
          </option>
        ))}
      </select>
      {fields.map((k, j) => (
        <label key={k}>
          {k}
          {i === 1 && j === 2 ? (
            <select
              value={values[j]}
              onChange={(e) => set({ ...v, [k]: e.target.value })}
            >
              <option>3</option>
              <option>5</option>
            </select>
          ) : (
            <input
              type={i < 3 && j < 3 ? "date" : "number"}
              min={i >= 3 || j >= 3 ? 0 : undefined}
              step="any"
              value={values[j]}
              onChange={(e) => set({ ...v, [k]: e.target.value })}
            />
          )}
        </label>
      ))}
      <div className="result">{result(i, values)}</div>
      <p className="muted">
        Uso orientativo. Confirma los resultados con el criterio clínico.
      </p>
    </aside>
  );
}
