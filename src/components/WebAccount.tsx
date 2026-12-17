import { useState } from "react";
import {
  checkout,
  local,
  payments,
  request,
  downloadBlob,
  attachment,
} from "../lib/portal";
import { pack, unpack } from "../lib/transfer";
import type { DB } from "../lib/db";
import { useApp } from "./ui";
export function WebAccount() {
  const { db } = useApp(),
    s = db.session[0];
  const [err, message] = useState(""),
    [code, set] = useState(""),
    [busy, wait] = useState(false);
  return (
    <section className="grid gap-4">
      <h2>Mi cuenta · {s.plan}</h2>
      {s.plan !== "Ilimitado" && s.plan !== "Anual" && (
        <>
          <button disabled={!payments} onClick={() => checkout().catch(alert)}>
            Acceso ilimitado · US$49 por año
          </button>
          {!payments && !local && (
            <p>Pagos aún no habilitados en este servidor.</p>
          )}
        </>
      )}
      {local && s.plan !== "Ilimitado" && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await request("activate", { code });
              window.dispatchEvent(new Event("refresh-data"));
              message("Licencia activada.");
            } catch (e) {
              message(String(e));
            }
          }}
        >
          <label>
            Licencia anual · Pago en línea pendiente de habilitación
            <input
              required
              value={code}
              onChange={(e) => set(e.target.value)}
            />
          </label>
          <button>Activar licencia</button>
        </form>
      )}
      {!local && s.plan === "Anual" && (
        <>
          <button
            onClick={() => request<string>("license").then(set).catch(alert)}
          >
            Ver licencia para Mac
          </button>
          {code && <textarea value={code} readOnly />}
        </>
      )}
      <details>
        <summary>Cambiar contraseña</summary>
        <form
          className="grid gap-3 my-3"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = e.currentTarget,
              v = new FormData(f);
            if (v.get("password") !== v.get("repeat"))
              return message("Las claves no coinciden.");
            try {
              await request("password", {
                current: v.get("current"),
                password: v.get("password"),
              });
              message("Clave modificada. Las otras sesiones se cerraron.");
              f.reset();
            } catch (e) {
              message(String(e));
            }
          }}
        >
          <input
            type="password"
            required
            name="current"
            placeholder="Contraseña actual"
          />
          <input
            type="password"
            required
            name="password"
            minLength={12}
            placeholder="Nueva contraseña · mínimo 12"
          />
          <input
            type="password"
            required
            name="repeat"
            placeholder="Confirma tu contraseña"
          />
          <button>Actualizar contraseña</button>
        </form>
      </details>
      <h3>Transferencia cifrada</h3>
      <p>
        Para importar, selecciona una copia .frc en una cuenta nueva. Para
        exportar, deja el archivo vacío y elige una clave de copia. Conserva la
        clave por separado.
      </p>
      <form
        className="grid gap-3"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = e.currentTarget,
            v = new FormData(f),
            pass = String(v.get("key")),
            file = v.get("file");
          wait(true);
          message("");
          try {
            if (file instanceof File && file.size) {
              const data = await unpack(await file.arrayBuffer(), pass);
              if (
                !confirm(
                  "¿Importar " +
                    data.patients.length +
                    " fichas? Se conservará la copia de origen.",
                )
              )
                return;
              const result = await request<DB>("import", {
                rev: Number(s.revision),
                data,
              });
              if (result.patients.length !== data.patients.length)
                throw Error("Verifica los registros importados.");
              window.dispatchEvent(new Event("refresh-data"));
              message("Importación verificada. Revisa la lista de pacientes.");
            } else {
              const data = structuredClone(db);
              delete data.session;
              for (const row of data.files)
                row.content = await attachment(row.id);
              downloadBlob(await pack(data, pass), "frc");
              message("Guarda el archivo cifrado en un lugar seguro.");
            }
            f.reset();
          } catch (e) {
            message(String(e));
          } finally {
            wait(false);
          }
        }}
      >
        {s.revision === "1" && <input type="file" name="file" accept=".frc" />}
        <input
          autoComplete="new-password"
          name="key"
          type="password"
          minLength={12}
          required
          placeholder="Clave de copia · mínimo 12 caracteres"
        />
        <button disabled={busy}>
          {busy ? "Procesando…" : "Procesar copia"}
        </button>
      </form>
      {err && <p role="status">{err}</p>}
    </section>
  );
}
