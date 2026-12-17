import { useState, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ShieldCheck } from "lucide-react";
import { unlock, type DB } from "../lib/db";
import logo from "../../logo.svg";
export function DesktopAccess({
  enter,
}: {
  enter: (d: DB, demo: boolean) => void;
}) {
  const [mode, set] = useState("Personal"),
    [legacy, old] = useState(false),
    [err, error] = useState(""),
    [busy, wait] = useState(false),
    [create, newAccount] = useState(false),
    [annual, choose] = useState(false);
  useEffect(() => {
    invoke<boolean>("exists", { demo: false })
      .then(old)
      .catch((e) => error(String(e)));
  }, []);
  const demo = mode === "Demo",
    team = mode === "Equipo",
    personal = mode === "Personal";
  return (
    <div className="access">
      <section>
        <div className="brand">
          <img src={logo} width={42} />
          Ayelen
        </div>
        <div className="flex gap-1 my-4 flex-wrap">
          {[
            "Personal",
            "Equipo",
            ...(legacy ? ["Clínica anterior"] : []),
            "Demo",
          ].map((x) => (
            <button
              key={x}
              disabled={busy}
              className={mode === x ? "" : "ghost"}
              onClick={() => {
                set(x);
                error("");
                newAccount(false);
                choose(false);
              }}
            >
              {x}
            </button>
          ))}
        </div>
        <h2>{create ? "Activar en este Mac o PC" : "Iniciar sesión"}</h2>
        <p className="muted my-2">
          {personal
            ? "Datos cifrados en este equipo. Si tienes acceso de por vida, ingresa sin código y se activará automáticamente."
            : demo
              ? "Base de prueba con tres pacientes ficticias."
              : team
                ? "Usa el perfil titular de la clínica y tus propias credenciales."
                : "Usa el usuario de tu instalación anterior."}
        </p>
        {personal && (
          <div className="flex gap-2 my-3">
            <button
              className={annual ? "ghost" : ""}
              onClick={() => choose(false)}
            >
              Prueba gratis · 3 días
            </button>
            <button
              className={annual ? "" : "ghost"}
              onClick={() => choose(true)}
            >
              Ilimitado · US$49 al año
            </button>
          </div>
        )}
        <form
          key={mode}
          className="grid gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            wait(true);
            error("");
            try {
              const v = new FormData(e.currentTarget),
                login = String(v.get("login")).trim().toLowerCase(),
                password = String(v.get("pass")),
                code = String(v.get("code") || "");
              const workspace = String(v.get("workspace") || "")
                .trim()
                .toLowerCase();
              const exists = team
                ? true
                : personal
                  ? await invoke<boolean>("personal_exists", { login })
                  : await invoke<boolean>("exists", { demo });
              if (!exists && !create) {
                newAccount(true);
                return;
              }
              if (!exists && password !== v.get("again"))
                throw Error("Las contraseñas no coinciden.");
              if (!exists && annual && !code)
                throw Error(
                  "Introduce tu licencia anual o elige prueba para activar el perfil sin código.",
                );
              enter(
                await unlock(
                  password,
                  demo,
                  login,
                  personal || team,
                  code,
                  workspace,
                ),
                demo,
              );
            } catch (e) {
              error(String(e));
            } finally {
              wait(false);
            }
          }}
        >
          {team && (
            <label>
              Titular de la clínica
              <input name="workspace" required autoCapitalize="none" />
            </label>
          )}
          <label>
            Usuario
            <input
              name="login"
              required
              autoCapitalize="none"
              autoCorrect="off"
              autoComplete="username"
              defaultValue={personal || team ? "" : "admin"}
              readOnly={demo}
              onChange={() => newAccount(false)}
            />
          </label>
          <label>
            Contraseña
            <input
              name="pass"
              type="password"
              required
              minLength={personal ? 9 : 12}
              autoComplete="current-password"
            />
          </label>
          {annual && (
            <label>
              Licencia anual
              <input name="code" placeholder="Código firmado del portal web" />
            </label>
          )}
          {create && (
            <label>
              Perfil nuevo · repite la contraseña
              <input
                name="again"
                required
                type="password"
                autoComplete="new-password"
              />
            </label>
          )}
          {err && <p role="alert">{err}</p>}
          <button disabled={busy}>
            <ShieldCheck />
            {busy ? "Abriendo…" : create ? "Activar y entrar" : "Continuar"}
          </button>
        </form>
        <p className="creator">FR Studio de Fabian R. Castro</p>
      </section>
    </div>
  );
}
