import { expect, it } from "vitest";
import { pack, unpack } from "./transfer";
it("la transferencia rechaza claves erróneas y copias manipuladas", async () => {
  const data = { patients: [{ id: "1", names: "Paciente ficticia" }] };
  const pass = crypto.randomUUID();
  const bytes = await (await pack(data, pass)).arrayBuffer();
  expect(new TextDecoder().decode(bytes)).not.toContain(data.patients[0].names);
  expect(await unpack(bytes, pass)).toEqual(data);
  await expect(unpack(bytes, "clave inválida")).rejects.toThrow();
  new Uint8Array(bytes)[35] ^= 1;
  await expect(unpack(bytes, pass)).rejects.toThrow();
});
