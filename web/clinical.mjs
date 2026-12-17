import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
export async function clinical(phone, nav) {
  const modal = phone.locator(".overlay");
  const click = (name) =>
    phone.locator("main").getByRole("button", { name, exact: true }).click();
  const closed = () => modal.waitFor({ state: "hidden", timeout: 4000 });
  async function submit() {
    for (const field of await modal.locator("select:required").all())
      if (!(await field.inputValue())) await field.selectOption({ index: 1 });
    for (const field of await modal
      .locator("textarea:required,input:required")
      .all()) {
      if (await field.inputValue()) continue;
      const name = await field.getAttribute("name");
      await field.fill(
        { cie: "Z34.0", fur: "2025-01-01", folio: "0001" }[name] ||
          "Ejemplo de prueba",
      );
    }
    await modal.getByRole("button", { name: "Guardar", exact: true }).click();
    await closed();
  }
  async function download(label) {
    const pending = phone.waitForEvent("download");
    phone.once("dialog", (d) => d.accept());
    await click(label);
    const file = await (await pending).path();
    assert.equal(readFileSync(file).subarray(0, 4).toString(), "%PDF");
    return file;
  }
  try {
    await click("+ Nota SOAP");
    await submit();
    await click("Nueva versión");
    await modal.locator("textarea").first().fill("Segunda versión");
    await submit();
    await phone
      .getByText("Segunda versión", { exact: false })
      .first()
      .waitFor();
    console.log("SOAP y versión");
    let file;
    for (const [tab, action, pdf] of [
      ["Prenatal", "Control prenatal"],
      ["Gineco", "Control ginecológico"],
      ["Exámenes", "Orden de exámenes", true],
      ["Recetas", "Receta", true],
      ["Facturación", "Boleta exenta", true],
    ]) {
      await click(tab);
      await click("+ " + action);
      await submit();
      if (pdf) file = await download("Guardar PDF");
      console.log(tab);
    }
    await click("Archivos");
    await click("+ Adjuntar archivo");
    await modal
      .locator("input[type=file]")
      .setInputFiles({
        name: "prueba.pdf",
        mimeType: "application/pdf",
        buffer: readFileSync(file),
      });
    await closed();
    await click("Escalas");
    for (const name of [
      "Apgar",
      "Bishop",
      "Silverman-Andersen",
      "Edimburgo EPDS",
      "LATCH",
    ]) {
      await click("+ Aplicar escala");
      await modal.locator("select").first().selectOption(name);
      await submit();
      console.log(name);
    }
    assert.equal(
      await phone.getByRole("button", { name: "Usar en SOAP" }).count(),
      6,
    );
    await phone.getByRole("button", { name: "Usar en SOAP" }).first().click();
    await submit();
    await nav("Agenda");
    await click("Nueva cita");
    await submit();
    for (const v of ["Semana", "Mes", "Día"]) await click(v);
    await phone.locator("main [draggable=true]").first().click();
    await modal.locator("[name=status]").selectOption("Confirmada");
    await submit();
    await phone
      .locator(".visit")
      .filter({ hasText: "Confirmada" })
      .first()
      .waitFor();
    console.log("Agenda");
  } catch (e) {
    console.log((await modal.allInnerTexts()).join("").slice(-300));
    throw e;
  }
}
