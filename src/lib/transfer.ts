import { invoke } from "@tauri-apps/api/core";
import type { DB } from "./db";
const enc = new TextEncoder();
export async function derive(password: string, salt: Uint8Array<ArrayBuffer>) {
  const material = await crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 600000, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
export async function pack(data: DB, password: string) {
  if (password.length < 12)
    throw Error("Usa al menos 12 caracteres para proteger la copia.");
  const salt = crypto.getRandomValues(new Uint8Array(16)),
    iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await derive(password, salt),
    enc.encode(JSON.stringify(data)),
  );
  return new Blob([enc.encode("FRC1"), salt, iv, encrypted]);
}
export async function unpack(
  buffer: ArrayBuffer,
  password: string,
): Promise<DB> {
  const b = new Uint8Array(buffer);
  if (new TextDecoder().decode(b.slice(0, 4)) !== "FRC1")
    throw Error("Archivo de transferencia inválido.");
  try {
    return JSON.parse(
      new TextDecoder().decode(
        await crypto.subtle.decrypt(
          { name: "AES-GCM", iv: b.slice(20, 32) },
          await derive(password, b.slice(4, 20)),
          b.slice(32),
        ),
      ),
    );
  } catch {
    throw Error("Contraseña incorrecta o archivo incompleto.");
  }
}
export async function exportDesktop(db: DB, password: string) {
  const data = structuredClone(db);
  for (const f of data.files)
    f.content = await invoke<string>("attachment", { id: f.id });
  delete data.session;
  for (const c of data.clinic) {
    delete c.backup;
    delete c.certificate;
  }
  const blob = await pack(data, password);
  return invoke<string>("export_file", {
    ext: "frc",
    bytes: Array.from(new Uint8Array(await blob.arrayBuffer())),
  });
}
