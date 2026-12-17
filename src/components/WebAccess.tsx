import { useState } from "react";
import { ShieldCheck } from "lucide-react";
import { local, access, checkout } from "../lib/portal";
import type { DB } from "../lib/db";
import logo from "../../logo.svg";
export function WebAccess({
  enter,
}: {
  enter: (d: DB, demo: boolean) => void;
}) {
  const [mode, choose] = useState("login"),
    [busy, wait] = useState(false),
    [err, error] = useState("");
  return (
    <div className="access">
      <section>
        <div className="brand">
          <img src={logo} width={42} />
          Ayelen
        </div>
        <p className="muted my-4">
          Acceso web · Solo datos ficticios durante las pruebas
        </p>
        <div className="grid grid-cols-2 gap-2 my-4">
          {[
            ["login", "Iniciar sesión"],
            [
              "trial",
              local
                ? "Activar · Prueba gratis 3 días"
                : "Prueba gratis · 3 días",
            ],
            ["annual", "Acceso ilimitado · US$49 al año"],
          ].map(([k, label]) => (
            <button
              key={k}
              type="button"
              disabled={busy}
              className={
                (k === mode ? "" : "ghost") +
                (k === "annual" ? " col-span-full" : "")
              }
              onClick={() => {
                choose(k);
                error("");
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="muted">
          {local
            ? mode === "annual"
              ? "El pago en línea aún no está habilitado. Si ya tienes una licencia, actívala en Configuración. Si ya creaste tu perfil, inicia sesión."
              : "Solo en este navegador. Borrar los datos del sitio elimina tus fichas. Exporta copias cifradas. Para empezar, elige Activar. Las cuentas liberadas no vencen."
            : mode === "trial"
              ? "72 horas sin tarjeta. Después conservas consulta y exportación."
              : mode === "annual"
                ? "Un pago por año. Sin renovación automática. Si ya tienes cuenta, ingresa para renovarla."
                : "Usa la misma cuenta en tus dispositivos."}
        </p>
        <form
          key={mode}
          className="grid gap-3 mt-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const v = new FormData(e.currentTarget),
              password = String(v.get("password"));
            if (mode !== "login" && v.get("repeat") !== password)
              return error("Las contraseñas no coinciden.");
            error("");
            wait(true);
            try {
              const d = await access(
                mode,
                String(v.get("login")).trim().toLowerCase(),
                password,
              );
              enter(d, false);
              if (!local && mode === "annual")
                await checkout().catch((e) => alert(String(e)));
            } catch (e) {
              error(String(e));
            } finally {
              wait(false);
            }
          }}
        >
          <label>
            Usuario
            <input
              name="login"
              required
              autoCorrect="off"
              autoCapitalize="none"
              autoComplete="username"
            />
          </label>
          <label>
            Contraseña
            <input
              name="password"
              required
              type="password"
              autoComplete={
                mode === "login" ? "current-password" : "new-password"
              }
              minLength={mode === "login" ? 1 : local ? 9 : 12}
            />
          </label>
          {mode !== "login" && (
            <label>
              Repite tu contraseña {local ? "" : "· mínimo 12 caracteres"}
              <input
                name="repeat"
                type="password"
                required
                autoComplete="new-password"
              />
            </label>
          )}
          {err && <p role="alert">{err}</p>}
          <button disabled={busy}>
            <ShieldCheck />
            {busy
              ? "Conectando…"
              : mode === "login"
                ? "Ingresar"
                : mode === "trial"
                  ? local
                    ? "Activar perfil"
                    : "Comenzar prueba"
                  : local
                    ? "Crear perfil para ingresar licencia"
                    : "Continuar al pago"}
          </button>
        </form>
        <p className="creator">FR Studio de Fabian R. Castro</p>
      </section>
    </div>
  );
}
