import { isTauri, invoke } from "@tauri-apps/api/core";
import type { DB, Entry } from "./db";
export const web = !isTauri();
export const local = import.meta.env.MODE === "mobile";
if (local && "serviceWorker" in navigator)
  navigator.serviceWorker
    .register(import.meta.env.BASE_URL + "sw.js")
    .catch(console.error);
let token = "";
export let payments = false;
export async function request<T>(route: string, body?: unknown): Promise<T> {
  const active = token;
  if (local) {
    const result = await (await import("./local")).api(route, body);
    if (active !== token && route !== "logout")
      throw Error("La cuenta cambió.");
    return result as T;
  }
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
