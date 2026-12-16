import { useState } from "react";
import { exportDesktop } from "../lib/transfer";
import { useApp } from "./ui";
export function Transfer() {
  const { db } = useApp();
  const [busy, wait] = useState(false);
  return (
    <section>
      <h2>Trasladar a la web</h2>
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
