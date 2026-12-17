import { clinical } from "./clinical.mjs";
import express from "express";
import { chromium, webkit, devices } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import assert from "node:assert/strict";
const http = express()
  .use("/gestionobstetrica", express.static("dist-mobile"))
  .listen(0, "127.0.0.1");
await once(http, "listening");
const browser = await (
  process.env.BROWSER === "webkit" ? webkit : chromium
).launch({ executablePath: process.env.BROWSER_PATH });
const phone = await browser.newPage({
  ...devices["iPhone 13"],
  locale: "es-CL",
});
phone.setDefaultTimeout(10000);
phone.on("pageerror", console.error);
const login = process.env.TEST_ACCOUNT || "prueba.local";
const password = randomBytes(16)
  .toString("hex")
  .slice(0, process.env.TEST_ACCOUNT ? 9 : 24);
const button = (name) =>
  phone.getByRole("button", { name, exact: true }).click();
const field = (key, value) => phone.locator("[name=" + key + "]").fill(value);
async function enter(user, pass, create = false) {
  if (create) await button(/Activar · Prueba/);
  await field("login", user);
  await field("password", pass);
  if (create) await field("repeat", pass);
  await phone.locator(".access form button").click();
}
const home = () =>
  phone.getByRole("heading", { name: "Inicio", exact: true }).waitFor();
const nav = async (name) => {
  await button("Menú");
  await button(name);
};
try {
  await phone.goto(
    process.env.TEST_SITE ||
      "http://127.0.0.1:" + http.address().port + "/gestionobstetrica/",
  );
  await enter(login, password, true);
  await home();
  await phone
    .getByText(process.env.TEST_ACCOUNT ? /· Ilimitado ·/ : /· Prueba ·/)
    .first()
    .waitFor();
  await phone.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  if (process.env.BROWSER !== "webkit") await phone.context().setOffline(true);
  await phone.getByRole("button", { name: "Nueva paciente" }).click();
  for (const [key, value] of Object.entries({
    names: "Ejemplo",
    surnames: "Ficticio",
    rut: "12345678-5",
    birthdate: "1990-05-01",
  }))
    await phone.locator('[name="' + key + '"]').fill(value);
  await phone.locator("[name=prevision]").selectOption("Particular");
  await phone.getByRole("button", { name: "Guardar", exact: true }).click();
  await phone.getByRole("heading", { name: "Ejemplo Ficticio" }).waitFor();
  if (process.env.CLINICAL) await clinical(phone, nav);
  await phone.reload();
  await enter(login, "incorrecta");
  await phone.getByRole("alert").waitFor();
  assert.equal(await phone.locator("main").count(), 0);
  await enter(login, password);
  await home();
  await nav("Pacientes");
  await phone.getByText("Ejemplo Ficticio", { exact: true }).waitFor();
  await nav("Configuración");
  const key = randomBytes(16).toString("hex");
  await field("key", key);
  const download = phone.waitForEvent("download");
  await button("Procesar copia");
  const file = await (await download).path();
  await nav("Cerrar sesión");
  await enter("otra.cuenta", key, true);
  await home();
  await nav("Configuración");
  await phone.locator("[name=file]").setInputFiles(file);
  await field("key", key);
  phone.once("dialog", (d) => d.accept());
  await button("Procesar copia");
  await phone.getByText(/Importación verificada/).waitFor();
  await phone
    .getByText(/Versión 2/)
    .first()
    .waitFor();
  await nav("Pacientes");
  await phone.getByText("Ejemplo Ficticio", { exact: true }).waitFor();
  console.log(
    "Acceso, plan, persistencia, rechazo de contraseña, cierre y restauración verificados",
  );
} catch (e) {
  if (!process.env.TEST_ACCOUNT)
    console.log((await phone.locator("body").innerText()).slice(0, 750));
  throw e;
} finally {
  await browser.close();
  http.close();
}
