import { expect, it } from "vitest";
import { risks } from "./clinical";
it("alerta PA sistólica o diastólica y límites de FCF", () => {
  expect(risks({ bp: "139/89", heart: "110" })).toEqual([]);
  expect(risks({ bp: "140/80", heart: "160" })).toHaveLength(1);
  expect(risks({ bp: "120/90", heart: "109" })).toHaveLength(2);
  expect(risks({ heart: "161", height: "24", auMin: "25" })).toHaveLength(2);
});
