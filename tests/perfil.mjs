import express from "express";
import { chromium } from "@playwright/test";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import assert from "node:assert/strict";
const server = express()
  .use("/gestionobstetrica", express.static("dist-mobile"))
  .listen(0, "127.0.0.1");
await once(server, "listening");
const browser = await chromium.launch({
  executablePath: process.env.BROWSER_PATH,
});
const context = await browser.newContext({
  viewport: { width: 1480, height: 940 },
});
context.setDefaultTimeout(5000);
const page = await context.newPage();
const url = "http://127.0.0.1:" + server.address().port + "/gestionobstetrica/";
const click = (label, target = page) =>
  target.getByRole("button", { name: label, exact: true }).click();
const fill = (key, value, target = page) =>
  target.locator("[name=" + key + "]").fill(value);
async function access(p, password, first = false) {
  await p.goto(url);
  if (first) await click(/Activar · Prueba/, p);
  await fill("login", "equipo.prueba", p);
  await fill("password", password, p);
  if (first) await fill("repeat", password, p);
  await p.locator(".access form button").click();
}
const home = (p) =>
  p.getByRole("heading", { name: "Inicio", exact: true }).waitFor();
const pass = randomBytes(20).toString("hex"),
  next = randomBytes(20).toString("hex");
const modal = page.locator(".overlay");
const save = async () => {
  await click("Guardar", modal);
  await modal.waitFor({ state: "hidden" });
};
const choose = (name, value) =>
  modal.locator("[name=" + name + "]").selectOption(value);
try {
  await access(page, pass, true);
  await home(page);
  await page.keyboard.press("Control+n");
  await fill("names", "Nombre");
  await fill("surnames", "Ficticio");
  await fill("birthdate", "1990-01-02");
  await choose("prevision", "Fonasa");
  await fill("rut", "12345678-1");
  await click("Guardar", modal);
  await page.getByText(/RUT inválido/).waitFor();
  await fill("rut", "12345678-5");
  await save();
  await page.keyboard.press("Control+k");
  await page.locator("#search").fill("12.345.678-5");
  await page.getByText("Nombre Ficticio", { exact: true }).click();
  await click("+ Nota SOAP");
  await choose("template", { index: 1 });
  await save();
  await click("Anular");
  await fill("void_reason", "Corrección de prueba");
  await fill("signature", "error");
  await click("Guardar", modal);
  await modal.getByText(/Clave incorrecta/).waitFor();
  await fill("signature", pass);
  await save();
  await page.getByText(/Anulación firmada/).waitFor();
  console.log("RUT, búsqueda y anulación con confirmación de identidad");
  await page.keyboard.press("Control+a");
  await click("Nueva cita");
  await choose("patient_id", { index: 1 });
  await choose("type", { index: 1 });
  await save();
  await click("Semana");
  const dest = page.locator(".calendar .day:not(.now)").first();
  await page.locator(".visit").dragTo(dest);
  await dest.locator(".visit").waitFor();
  console.log("Cita reprogramada al arrastrar");
  await click("Configuración");
  const add = async (title) =>
    click(
      "Agregar",
      page
        .locator("section")
        .filter({
          has: page.getByRole("heading", { name: title, exact: true }),
        }),
    );
  await add("Prestaciones");
  await fill("name", "Prestación ficticia", modal);
  await fill("price", "42000");
  await save();
  await add("Plantillas");
  await fill("name", "Plantilla ficticia", modal);
  await choose("kind", "Exámenes");
  await fill("text", "Prueba", modal);
  await save();
  await add("Clínica");
  for (const [name, value] of Object.entries({
    name: "Centro de pruebas",
    rut: "12345678-5",
    phone: "00000000",
    address: "Dirección ficticia",
  }))
    await fill(name, value, modal);
  await save();
  console.log("Prestación, plantilla y datos de clínica");
  const second = await context.newPage();
  await access(second, pass);
  await home(second);
  await click("Configuración", second);
  await second
    .locator("section")
    .filter({
      has: second.getByRole("heading", { name: "Prestaciones", exact: true }),
    })
    .getByText("Agregar")
    .click();
  await fill("name", "Borrador", second.locator(".overlay"));
  await fill("price", "50000", second);
  await add("Prestaciones");
  await fill("name", "Cambio concurrente", modal);
  await fill("price", "51000");
  await save();
  await click("Guardar", second);
  await second.getByText(/Hay cambios desde otra pestaña/).waitFor();
  assert.equal(
    await second.locator(".overlay [name=name]").inputValue(),
    "Borrador",
  );
  await click("Cerrar", second);
  await page.getByText("Cambiar contraseña", { exact: true }).click();
  await fill("current", pass);
  await fill("password", next);
  await fill("repeat", next);
  await click("Actualizar contraseña");
  await page.getByText(/Clave modificada/).waitFor();
  await second.bringToFront();
  await second.locator(".access").waitFor({ timeout: 12000 });
  await access(page, pass);
  await page.getByRole("alert").waitFor();
  await access(page, next);
  await home(page);
  console.log("Edición concurrente y rotación de clave");
  await page.clock.setFixedTime(new Date(Date.now() + 4 * 86400000));
  await access(page, next);
  await home(page);
  await page.getByText(/Acceso vencido/).waitFor();
  await click("Pacientes");
  await page.getByText("Nombre Ficticio", { exact: true }).waitFor();
  await click("Configuración");
  await page.getByText("Procesar copia").waitFor();
  console.log("Tras 72 horas se conserva lectura y exportación");
} finally {
  await browser.close();
  server.close();
}
