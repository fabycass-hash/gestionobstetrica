import { useState } from "react";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { today, add } from "../lib/calculators";
import { id, type Row } from "../lib/db";
import {
  useApp,
  Modal,
  Form,
  patient,
  professional,
  full,
} from "../components/ui";
export function Agenda() {
  const { db, put } = useApp(),
    [day, set] = useState(today()),
    [view, mode] = useState("Semana"),
    [item, edit] = useState<Row>();
  const [filters, filter] = useState<Record<string, string>>({});
  const month = view === "Mes",
    single = view === "Día",
    start = month ? day.slice(0, 7) + "-01" : day;
  const first = single
    ? day
    : add(start, -((new Date(start).getUTCDay() + 6) % 7));
  function move(n: number) {
    const d = new Date(start);
    d.setUTCMonth(d.getUTCMonth() + n);
    set(month ? d.toISOString().slice(0, 10) : add(day, n * (single ? 1 : 7)));
  }
  const create = (s: string) =>
    edit({
      id: id(),
      date: s + "T09:00",
      duration: "30",
      status: "Pendiente",
      professional_id:
        db.session[0].role === "Recepción" ? db.users[0].id : db.session[0].id,
    });
  async function change(r: Row) {
    const clash = db.appointments.some(
      (a) =>
        a.id !== r.id &&
        a.status !== "Cancelada" &&
        r.status !== "Cancelada" &&
        (a.professional_id === r.professional_id ||
          (!!r.box && r.box === a.box)) &&
        Date.parse(a.date) < Date.parse(r.date) + Number(r.duration) * 60000 &&
        Date.parse(r.date) < Date.parse(a.date) + Number(a.duration) * 60000,
    );
    if (clash)
      throw Error("El profesional o el box tiene otra cita en ese horario.");
    await put(["appointments", r]);
    edit(undefined);
  }
  return (
    <>
      <header className="flex-wrap">
        <div className="flex gap-1">
          {["Día", "Semana", "Mes"].map((x) => (
            <button
              key={x}
              className={x === view ? "" : "ghost"}
              onClick={() => mode(x)}
            >
              {x}
            </button>
          ))}
        </div>
        <button onClick={() => create(day)}>
          <Plus /> Nueva cita
        </button>
      </header>
      <div className="flex gap-2">
        {Object.entries({
          professional_id: "Profesional",
          type: "Tipo",
          status: "Estado",
        }).map(([k, label]) => (
          <select
            key={k}
            onChange={(e) => filter({ ...filters, [k]: e.target.value })}
          >
            <option value="">{label} · Todos</option>
            {[...new Set(db.appointments.map((a) => a[k]))].map((x) => (
              <option key={x} value={x}>
                {k === "professional_id"
                  ? db.users.find((u) => u.id === x)?.name
                  : x}
              </option>
            ))}
          </select>
        ))}
      </div>
      <header>
        <button className="ghost" onClick={() => move(-1)}>
          <ChevronLeft />
        </button>
        <input
          className="max-w-48"
          type="date"
          value={day}
          onChange={(e) => e.target.value && set(e.target.value)}
        />
        <button className="ghost" onClick={() => set(today())}>
          Hoy
        </button>
        <button className="ghost" onClick={() => move(1)}>
          <ChevronRight />
        </button>
      </header>
      <p>Arrastra una cita a otro día para moverla conservando la hora.</p>
      <section className="overflow-auto">
        <div className={single ? "" : "calendar"}>
          {Array.from({ length: single ? 1 : month ? 42 : 7 }, (_, i) => {
            const s = add(first, i);
            return (
              <div
                key={s}
                className={"day " + (s === today() ? "now" : "")}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const r = db.appointments.find(
                    (a) => a.id === e.dataTransfer.getData("text/plain"),
                  );
                  if (r)
                    change({ ...r, date: s + r.date.slice(10) }).catch((e) =>
                      alert(e),
                    );
                }}
              >
                <button
                  className="plain"
                  onClick={() => {
                    set(s);
                    mode("Día");
                  }}
                >
                  {new Date(s + "T12:00").toLocaleDateString("es-CL", {
                    weekday: "short",
                    day: "numeric",
                    month: "numeric",
                  })}
                </button>
                {db.appointments
                  .filter(
                    (a) =>
                      a.date.startsWith(s) &&
                      Object.entries(filters).every(
                        ([k, v]) => !v || a[k] === v,
                      ),
                  )
                  .sort((a, b) => a.date.localeCompare(b.date))
                  .map((a) => (
                    <button
                      className="visit"
                      key={a.id}
                      draggable
                      onDragStart={(e) =>
                        e.dataTransfer.setData("text/plain", a.id)
                      }
                      onClick={() => edit(a)}
                    >
                      <b>
                        {a.date.slice(11)} · {a.duration} min
                      </b>
                      <p>
                        {full(db.patients.find((p) => p.id === a.patient_id))}
                      </p>
                      {a.type} · {a.status}
                      <p>
                        {db.users.find((u) => u.id === a.professional_id)?.name}
                      </p>
                    </button>
                  ))}
                <button
                  className="plain"
                  title="Agendar"
                  onClick={() => create(s)}
                >
                  <Plus />
                </button>
              </div>
            );
          })}
        </div>
      </section>
      {item && (
        <Modal title="Cita" close={() => edit(undefined)}>
          <button
            className="ghost mb-3"
            onClick={() => {
              const msg =
                "Recordatorio de cita: " +
                item.date.replace("T", " a las ") +
                ". Por favor confirma tu asistencia.";
              navigator.clipboard
                .writeText(msg)
                .then(() => alert("Recordatorio copiado para WhatsApp"))
                .catch(() => prompt("Copia el recordatorio", msg));
            }}
          >
            Copiar recordatorio para WhatsApp
          </button>
          <Form
            initial={item}
            fields={[
              patient(db),
              professional(db),
              ["date", "Fecha y hora", "datetime-local"],
              ["duration", "Duración (min)", ["15", "30", "45", "60"]],
              ["box", "Box", "text", true],
              [
                "type",
                "Tipo de atención",
                [
                  "Control prenatal",
                  "Control ginecológico",
                  "Ecografía",
                  "Puerperio",
                  "Urgencia",
                ],
              ],
              [
                "status",
                "Estado",
                [
                  "Pendiente",
                  "Confirmada",
                  "En sala",
                  "Atendida",
                  "Cancelada",
                  "No asistió",
                ],
              ],
            ]}
            submit={change}
          />
        </Modal>
      )}
    </>
  );
}
