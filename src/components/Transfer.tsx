import { invoke } from "@tauri-apps/api/core";
import { unpack } from "../lib/transfer";
import { useState } from "react";
import { exportDesktop } from "../lib/transfer";
import { useApp } from "./ui";
export function Transfer() {
  const { db } = useApp();
  const [busy, wait] = useState(false);
  return (
    <section>
      <h2>Transferencia cifrada</h2>
      {db.session[0].id === "admin" && !db.patients.length && (
        <details className="my-4">
          <summary>Importar una copia de Ayelen</summary>
          <form
            className="grid gap-3 my-3"
            onSubmit={async (e) => {
              e.preventDefault();
              const v = new FormData(e.currentTarget);
              wait(true);
              try {
                const data = await unpack(
                  await (v.get("file") as File).arrayBuffer(),
                  String(v.get("key")),
                );
                if (
                  !confirm(
                    "¿Importar " +
                      data.patients.length +
                      " pacientes en esta base vacía? No se trasladan las contraseñas.",
                  )
                )
                  return;
                await invoke("restore", { data });
                alert(
                  "Copia importada. Ingresa de nuevo para revisar las fichas.",
                );
                await invoke("lock");
                location.reload();
              } catch (e) {
                alert(String(e));
              } finally {
                wait(false);
              }
            }}
          >
            <input type="file" name="file" accept=".frc" required />
            <input
              type="password"
              name="key"
              required
              placeholder="Clave de la copia"
            />
            <button disabled={busy}>Importar fichas</button>
          </form>
        </details>
      )}
      <p className="my-3">
        Genera una copia cifrada de las fichas y los adjuntos. Conserva la clave
        de la copia por separado. La base local queda intacta.
      </p>
      <form
        className="grid gap-3"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget,
            v = new FormData(form);
          if (v.get("key") !== v.get("again"))
            return alert("Las contraseñas no coinciden.");
          wait(true);
          try {
            const name = await exportDesktop(db, String(v.get("key")));
            form.reset();
            alert("Copia guardada en Descargas: " + name);
          } catch (e) {
            alert(String(e));
          } finally {
            wait(false);
          }
        }}
      >
        <input
          type="password"
          required
          minLength={12}
          name="key"
          autoComplete="new-password"
          placeholder="Clave de copia · mínimo 12 caracteres"
        />
        <input
          type="password"
          name="again"
          required
          autoComplete="new-password"
          placeholder="Repite la clave de copia"
        />
        <button disabled={busy}>
          {busy ? "Cifrando…" : "Exportar copia cifrada"}
        </button>
      </form>
    </section>
  );
}
