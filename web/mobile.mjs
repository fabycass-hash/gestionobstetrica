import { chromium, webkit, devices } from "@playwright/test";
import { server } from "./server.mjs";
import { mkdtempSync, rmSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { once } from "node:events";
const dir = mkdtempSync(join(tmpdir(), "fr-mobile-"));
const service = server(dir);
const http = service.app.listen(0, "127.0.0.1");
await once(http, "listening");
const url = "http://127.0.0.1:" + http.address().port;
const engine = process.env.BROWSER === "webkit" ? webkit : chromium;
const browser = await engine.launch({
  executablePath: process.env.BROWSER_PATH || undefined,
});
const password = randomBytes(24).toString("hex");
const errors = [];
async function fit(page) {
  assert.ok(
    await page.evaluate(() =>
      [
        document.documentElement,
        ...document.querySelectorAll("main,.overlay section,.access"),
      ].every((x) => x.scrollWidth <= x.clientWidth + 2),
    ),
    "Desborde en " + page.viewportSize().width + " px",
  );
}
async function screen(model, create = false) {
  const options = model
    ? devices[model]
    : { viewport: { width: 1440, height: 900 } };
  assert.ok(options);
  const page = await browser.newPage({
    ...options,
    locale: "es-CL",
    deviceScaleFactor: 1,
  });
  page.setDefaultTimeout(12000);
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(url);
  await page.locator("[name=login]").waitFor();
  await fit(page);
  if (create) await page.getByRole("button", { name: /Prueba gratis/ }).click();
  await page.locator("[name=login]").fill("prueba.movil");
  await page.locator("[name=password]").fill(password);
  if (create) await page.locator("[name=repeat]").fill(password);
  await page.locator(".access form button").click();
  await page.getByRole("heading", { name: "Inicio", exact: true }).waitFor();
  await fit(page);
  console.log("Acceso y diseño", model || "Escritorio", page.viewportSize());
  return page;
}
async function patients(page) {
  if (page.viewportSize().width <= 1059)
    await page.getByRole("button", { name: "Menú", exact: true }).click();
  await page
    .locator("nav")
    .getByRole("button", { name: "Pacientes", exact: true })
    .click();
  await page.getByRole("heading", { name: "Pacientes", exact: true }).waitFor();
}
try {
  const phone = await screen("iPhone 13", true);
  const tablet = await screen("iPad Pro 11");
  const desktop = await screen();
  await patients(tablet);
  await patients(desktop);
  await phone.getByRole("button", { name: "Nueva paciente" }).click();
  await fit(phone);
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
  await fit(phone);
  for (const p of [tablet, desktop]) {
    await p.getByText("Ejemplo Ficticio", { exact: true }).waitFor();
    await fit(p);
  }
  console.log("Ficha sincronizada en tres sesiones");
  await phone.getByRole("button", { name: "Editar datos" }).click();
  await phone.locator("[name=names]").fill("Borrador");
  await desktop.getByText("Ejemplo Ficticio", { exact: true }).click();
  await desktop.getByRole("button", { name: "Editar datos" }).click();
  await desktop.locator("[name=names]").fill("Actualizado");
  await desktop.getByRole("button", { name: "Guardar", exact: true }).click();
  await desktop
    .getByRole("heading", { name: "Actualizado Ficticio" })
    .waitFor();
  await phone.getByRole("button", { name: "Guardar", exact: true }).click();
  await phone.getByText(/Hay cambios desde otro dispositivo/).waitFor();
  assert.equal(await phone.locator("[name=names]").inputValue(), "Borrador");
  await phone.getByRole("button", { name: "Cerrar", exact: true }).click();
  await phone.getByRole("heading", { name: "Actualizado Ficticio" }).waitFor();
  console.log("Edición simultánea protegida");
  await phone.getByRole("button", { name: "Calculadora", exact: true }).click();
  await phone.locator("aside").waitFor();
  await phone.locator("aside select").first().selectOption("3");
  await phone.locator("aside input").nth(0).fill("500");
  await phone.locator("aside input").nth(1).fill("1100");
  await phone.getByText("120.0 %").waitFor();
  await fit(phone);
  assert.deepEqual(errors, []);
  console.log("Calculadora correcta, sin errores de interfaz");
} finally {
  await browser.close();
  http.close();
  service.stop();
  rmSync(dir, { recursive: true, force: true });
}
