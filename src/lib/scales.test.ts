import { it, expect } from "vitest";
import { score } from "./scales";
it("escalas", () => {
  expect(score("Bishop", [3, 3, 3, 2, 2]).score).toBe(13);
  expect(score("Apgar", [2, 2, 2, 2, 2], 5).text).toContain("5 min");
  expect(score("Silverman-Andersen", [0, 0, 0, 0, 0]).score).toBe(0);
  expect(score("LATCH", [1, 1, 1, 1, 2]).text).toContain("apoyo");
  expect(score("Edimburgo EPDS", Array(10).fill(2)).text).toContain("Derivar");
  expect(() => score("Apgar", [3, 0, 0, 0, 0])).toThrow();
});
