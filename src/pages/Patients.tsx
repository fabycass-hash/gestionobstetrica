import { useState } from "react";
import { risks } from "../lib/clinical";
import { age, rut, fur, today } from "../lib/calculators";
import type { Row, DB } from "../lib/db";
import {
  useApp,
  Modal,
  Form,
  full,
  date,
  money,
  type Field,
} from "../components/ui";
import {
  CalendarDays,
  Clock3,
  Wallet,
  Users,
  ArrowRight,
  Plus,
} from "lucide-react";
export function PatientForm({ p, close }: { p?: Row; close: () => void }) {
  const { put, go } = useApp();
  const fields: Field[] = [
    ["names", "Nombres"],
    ["surnames", "Apellidos"],
    ["rut", "RUT"],
    ["birthdate", "Fecha de nacimiento", "date"],
    ["phone", "Teléfono", "tel", true],
    ["email", "Correo electrónico", "email", true],
    [
      "prevision",
      "Previsión",
      [
        "Fonasa",
        "Fonasa A",
        "Fonasa B",
        "Fonasa C",
        "Fonasa D",
        "Isapre",
        "Particular",
      ],
    ],
    [
      "blood_type",
      "Grupo sanguíneo",
      ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"],
      true,
    ],
    ["address", "Dirección", "text", true],
    ["emergency", "Contacto de emergencia", "text", true],
    ["plan", "Plan de salud", "text", true],
    [
      "category",
      "Seguimiento",
      ["Embarazadas", "Puerperio", "Ginecológicas"],
      true,
    ],
    ["history", "Antecedentes", "area", true],
    ["allergies", "Alergias", "area", true],
  ];
  return (
    <Modal title={p ? "Editar paciente" : "Nueva paciente"} close={close}>
      <Form
        fields={fields}
        initial={p}
        extra={(v) => v.birthdate && <p>Edad: {age(v.birthdate)} años</p>}
        submit={async (v) => {
          const normalized = rut(v.rut);
          if (!normalized && !(p?.rut.startsWith("DEMO-") && p.rut === v.rut))
            throw Error("RUT inválido. Revisa el dígito verificador.");
          await put(["patients", { ...v, rut: normalized || v.rut }]);
          close();
          go("Ficha", v.id);
        }}
      />
    </Modal>
  );
}
export function latest(db: DB, pid: string) {
  return [...db.prenatal_controls, ...db.gyne_controls]
    .filter((r) => r.patient_id === pid)
    .sort(
      (a, b) =>
        b.date.localeCompare(a.date) ||
        b.created_at.localeCompare(a.created_at),
    )[0];
}
export function Patients() {
  const { db, query, setQuery, go, edit } = useApp();
  const [category, filter] = useState("");
  const clean = (s: string) =>
    s
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f. -]/g, "");
  const rows = db.patients.filter(
    (p) =>
      (!category ||
        (p.category ||
          (latest(db, p.id)?.fur ? "Embarazadas" : "Ginecológicas")) ===
          category) &&
      clean(full(p) + " " + p.rut + (p.phone || "")).includes(clean(query)),
  );
  return (
    <>
      <header>
        <input
          id="search"
          className="max-w-md"
          placeholder="Nombre, teléfono o RUT"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select className="max-w-44" onChange={(e) => filter(e.target.value)}>
          <option value="">Todas</option>
          <option>Embarazadas</option>
          <option>Puerperio</option>
          <option>Ginecológicas</option>
        </select>
        <button onClick={() => edit()}>
          <Plus /> Nueva paciente
        </button>
      </header>
      <section>
        {rows.map((p) => (
          <button className="line" key={p.id} onClick={() => go("Ficha", p.id)}>
            <Avatar p={p} />
            <b className="flex-1">{full(p)}</b>
            <span>{p.rut}</span>
            <span>{age(p.birthdate)} años</span>
            <ArrowRight />
          </button>
        ))}
        {!rows.length && "Sin pacientes para mostrar."}
      </section>
    </>
  );
}
export function Avatar({ p }: { p: Row }) {
  return (
    <span className="avatar">
      {p.names[0]}
      {p.surnames[0]}
    </span>
  );
}
export function Dashboard() {
  const { db, go } = useApp(),
    day = today();
  const visits = db.appointments
    .filter((a) => a.date.startsWith(day) && a.status !== "Cancelada")
    .sort((a, b) => a.date.localeCompare(b.date));
  const controls = db.patients.map((p) => latest(db, p.id)).filter(Boolean);
  const overdue = controls.filter((c) => c.next_date && c.next_date < day);
  const trimester = [0, 0, 0];
  controls.forEach((c) => {
    if (c.fur && c.gestation !== "Finalizada") {
      const w = fur(c.fur).weeks;
      if (w >= 0 && w <= 42) trimester[w < 14 ? 0 : w < 28 ? 1 : 2]++;
    }
  });
  const total = db.invoices
    .filter((r) => r.date === day)
    .reduce((n, r) => n + Number(r.amount), 0);
  const cards = [
    { icon: CalendarDays, label: "Citas de hoy", value: visits.length },
    { icon: Clock3, label: "Controles atrasados", value: overdue.length },
    {
      icon: Users,
      label: "Embarazadas",
      value: trimester.reduce((a, b) => a + b),
    },
    { icon: Wallet, label: "Ingresos de hoy", value: money(total) },
  ];
  return (
    <>
      <div className="metrics">
        {cards.map((c) => (
          <section key={c.label}>
            <c.icon />
            <strong>{c.value}</strong>
            {c.label}
            {c.label === "Ingresos de hoy" && (
              <p>
                Mes:{" "}
                {money(
                  db.invoices
                    .filter((r) => r.date.startsWith(day.slice(0, 7)))
                    .reduce((s, r) => s + Number(r.amount), 0),
                )}
              </p>
            )}
          </section>
        ))}
      </div>
      {controls
        .filter((c) => risks(c).length)
        .map((c) => (
          <button
            className="roja"
            key={c.id}
            onClick={() => go("Ficha", c.patient_id)}
          >
            {full(db.patients.find((p) => p.id === c.patient_id))} ·{" "}
            {risks(c).join(" · ")}
          </button>
        ))}
      <section>
        <header>
          <h2>Agenda de hoy</h2>
          <button className="plain" onClick={() => go("Agenda")}>
            Ver agenda <ArrowRight />
          </button>
        </header>
        {visits.map((a) => {
          const p = db.patients.find((p) => p.id === a.patient_id)!;
          return (
            <button
              key={a.id}
              className="line"
              onClick={() => go("Ficha", p.id)}
            >
              <time>{a.date.slice(11)}</time>
              <Avatar p={p} />
              <div className="flex-1">
                <b>{full(p)}</b>
                <p>
                  {a.type} · {a.duration} min
                </p>
              </div>
              <span className={"pill " + a.status}>{a.status}</span>
            </button>
          );
        })}
        {!visits.length && "No hay citas para hoy."}
      </section>
      <div className="grid grid-cols-2 gap-4">
        <section>
          <h3>Por trimestre</h3>
          {trimester.map((n, i) => (
            <div className="my-3" key={i}>
              <header>
                <span>{i + 1}° trimestre</span>
                <b>{n}</b>
              </header>
              <progress value={n} max={Math.max(1, ...trimester)} />
            </div>
          ))}
        </section>
        <section>
          <h3>Controles atrasados</h3>
          {overdue.map((c) => (
            <button
              key={c.id}
              className="line"
              onClick={() => go("Ficha", c.patient_id)}
            >
              <div>
                {full(db.patients.find((p) => p.id === c.patient_id))}
                <p>Desde el {date(c.next_date)}</p>
              </div>
              <ArrowRight />
            </button>
          ))}
          {!overdue.length && "Todo al día."}
        </section>
      </div>
    </>
  );
}
