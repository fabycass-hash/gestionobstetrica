import { DesktopAccess as Access } from "./components/DesktopAccess";
import { createRoot } from "react-dom/client";
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  LayoutDashboard,
  CalendarDays,
  Users,
  FileText,
  Receipt,
  Settings2,
  LogOut,
  Calculator,
  Search,
  ShieldCheck,
  UserPlus,
} from "lucide-react";
import { close, save, unlock, type DB, type Row } from "./lib/db";
import { Context } from "./components/ui";
import Panel from "./components/Calculator";
import { Dashboard, Patients, PatientForm } from "./pages/Patients";
import { Chart } from "./pages/Chart";
import { Orders } from "./pages/Orders";
import { Settings } from "./pages/Settings";
import { Agenda } from "./pages/Agenda";
import logo from "../logo.svg";
import "./style.css";
const pages = {
  Inicio: LayoutDashboard,
  Agenda: CalendarDays,
  Pacientes: Users,
  "Órdenes y recetas": FileText,
  Facturación: Receipt,
  Configuración: Settings2,
};
function Brand() {
  return (
    <div className="brand">
      <img src={logo} width={42} />
      FR-ObstetriCare
    </div>
  );
}
function App() {
  const [db, update] = useState<DB>(),
    [demo, mark] = useState(false),
    [page, set] = useState("Inicio"),
    [pid, select] = useState(""),
    [tab, tabs] = useState(""),
    [query, setQuery] = useState(""),
    [form, show] = useState<Row | null>(),
    [panel, toggle] = useState(true);
  const role = db?.session[0].role,
    read = role === "Lectura",
    front = role === "Recepción",
    admin = role === "Admin";
  function go(name: string, p = "", t = "") {
    if (front && name === "Ficha") return;
    select(p);
    tabs(t);
    set(name);
    document.querySelector("main")?.scrollTo(0, 0);
  }
  function exit() {
    update(undefined);
    go("Inicio");
    show(undefined);
    setQuery("");
    close().catch(alert);
  }
  function search() {
    go("Pacientes");
    setTimeout(() => document.getElementById("search")?.focus(), 50);
  }
  useEffect(() => {
    if (!role) return;
    let last = Date.now(),
      ping = last;
    const beat = (backup: boolean) =>
      invoke("heartbeat", { backup }).catch((e) => {
        if (String(e) === "Sesión cerrada") exit();
        else alert(String(e));
      });
    function active() {
      const now = Date.now();
      if (now - last >= 1800000) return exit();
      last = now;
      if (last - ping > 15000) {
        ping = now;
        beat(false);
      }
    }
    function key(e: KeyboardEvent) {
      if (!e.metaKey && !e.ctrlKey) return;
      const k = e.key.toLowerCase();
      if (k === "c" && window.getSelection()?.toString()) return;
      if (
        k === "a" &&
        e.target instanceof HTMLElement &&
        e.target.matches("input,textarea")
      )
        return;
      if (!["a", "k", "c", "n"].includes(k)) return;
      e.preventDefault();
      if (k === "a" && !read) go("Agenda");
      if (k === "k") search();
      if (k === "n" && !read) show(null);
      if (k === "c") toggle((x) => !x);
    }
    beat(true);
    const timer = setInterval(() => {
        if (Date.now() - last >= 1800000) exit();
      }, 1000),
      backup = setInterval(() => beat(true), 600000);
    for (const k of ["keydown", "pointerdown", "pointermove", "wheel"])
      window.addEventListener(k, active);
    window.addEventListener("keydown", key);
    return () => {
      clearInterval(timer);
      clearInterval(backup);
      for (const k of ["keydown", "pointerdown", "pointermove", "wheel"])
        window.removeEventListener(k, active);
      window.removeEventListener("keydown", key);
    };
  }, [role]);
  if (!db)
    return (
      <Access
        enter={(d, m) => {
          update(d);
          mark(m);
          set(d.session[0].role === "Lectura" ? "Pacientes" : "Inicio");
        }}
      />
    );
  const me = db.users.find((u) => u.id === db.session[0].id)!;
  return (
    <Context.Provider
      value={{
        db,
        put: async (...entries) => {
          const d = await save(entries);
          update((old) => (old ? d : old));
        },
        go,
        edit: (p) => show(p || null),
        query,
        setQuery,
      }}
    >
      <div className={"shell " + (read ? "readonly" : "")}>
        <nav>
          <Brand />
          <div className="mt-10 grid gap-2">
            {Object.entries(pages)
              .filter(
                ([name]) =>
                  admin ||
                  (read
                    ? name === "Pacientes"
                    : front
                      ? [
                          "Inicio",
                          "Pacientes",
                          "Agenda",
                          "Facturación",
                        ].includes(name)
                      : !["Facturación", "Configuración"].includes(name)),
              )
              .map(([name, Icon]) => (
                <button
                  key={name}
                  className={
                    (page === "Ficha" ? "Pacientes" : page) === name
                      ? "active"
                      : ""
                  }
                  onClick={() => go(name)}
                >
                  <Icon />
                  {name}
                </button>
              ))}
          </div>
          <div className="mt-auto">
            <b>{me.name}</b>
            <p>
              {role} · {demo ? "Demo" : db.session[0].plan}
              {Number(db.session[0].expires) > 0 && (
                <span className="block">
                  Hasta{" "}
                  {new Date(Number(db.session[0].expires)).toLocaleString(
                    "es-CL",
                  )}
                </span>
              )}
            </p>
            <button className="mt-4" onClick={exit}>
              <LogOut />
              Cerrar sesión
            </button>
          </div>
        </nav>
        <main>
          <div className="content">
            <header>
              <div>
                <p className="muted capitalize">
                  {new Date().toLocaleDateString("es-CL", {
                    weekday: "long",
                    day: "numeric",
                    month: "long",
                  })}
                </p>
                {db.session[0].plan === "Vencido" && (
                  <p role="alert">
                    Acceso vencido. Conservas la consulta y exportación. Renueva
                    con tu licencia anual.
                  </p>
                )}
                <h1>{page === "Ficha" ? "Ficha clínica" : page}</h1>
              </div>
              <div className="flex gap-2">
                <button
                  className="ghost"
                  title="Buscar pacientes"
                  onClick={search}
                >
                  <Search />
                </button>
                {!read && page !== "Pacientes" && (
                  <button title="Nueva paciente" onClick={() => show(null)}>
                    <UserPlus /> Nueva paciente
                  </button>
                )}
                {!panel && (
                  <button onClick={() => toggle(true)}>
                    <Calculator />
                  </button>
                )}
              </div>
            </header>
            {page === "Inicio" ? (
              <Dashboard />
            ) : page === "Agenda" ? (
              <Agenda />
            ) : page === "Pacientes" ? (
              <Patients />
            ) : page === "Ficha" ? (
              <Chart key={pid} pid={pid} initial={tab} />
            ) : page === "Configuración" ? (
              <Settings />
            ) : (
              <Orders key={page} billing={page === "Facturación"} />
            )}
          </div>
        </main>
        <div hidden={!panel}>
          <Panel toggle={() => toggle(false)} />
        </div>
        {form !== undefined && (
          <PatientForm p={form || undefined} close={() => show(undefined)} />
        )}
      </div>
    </Context.Provider>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
