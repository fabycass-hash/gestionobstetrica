import { isTauri, invoke } from "@tauri-apps/api/core";
import type { DB, Entry } from "./db";
export const web = !isTauri();
let token = "";
export let payments = false;
export async function request<T>(route: string, body?: unknown): Promise<T> {
  const active = token;
  const r = await fetch("/api/" + route, {
    method: body ? "POST" : "GET",
    cache: "no-store",
    headers: {
      Authorization: "Bearer " + active,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const result = await r.json();
  if (active !== token && route !== "logout") throw Error("La cuenta cambió.");
  if (!r.ok) {
    if (result.message === "Sesión cerrada")
      window.dispatchEvent(new Event("session-end"));
    throw Error(result.message || "No se pudo completar la operación.");
  }
  return result;
}
export async function access(mode: string, login: string, password: string) {
  const r = await request<{ token: string; db: DB; payments: boolean }>(
    "access",
    { mode, login, password },
  );
  token = r.token;
  payments = r.payments;
  return r.db;
}
export function signout() {
  const pending = request("logout", {});
  token = "";
  return pending;
}
export const attachment = (id: string) =>
  web
    ? request<string>("file/" + encodeURIComponent(id))
    : invoke<string>("attachment", { id });
export function saveRemote(batch: Entry[], revision: number) {
  return request<DB>("save", { rev: revision, batch });
}
export async function checkout() {
  const { url } = await request<{ url: string }>("checkout", {});
  if (new URL(url).origin !== "https://checkout.stripe.com")
    throw Error("Destino de pago desconocido");
  location.assign(url);
}
export function downloadBlob(blob: Blob, ext: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "Ayelen-" + Date.now() + "." + ext;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
