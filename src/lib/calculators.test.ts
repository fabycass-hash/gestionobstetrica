import { it, expect } from "vitest";
import {
  fur,
  fiv,
  eco,
  beta,
  ila,
  discordance,
  rut,
  naegele,
  imc,
} from "./calculators";
it("FUR", () => {
  expect(fur("2026-01-05", "2026-04-10")).toEqual({
    weeks: 13,
    days: 4,
    total: 95,
    fpp: "2026-10-12",
  });
  expect(naegele("2026-01-05")).toBe("2026-10-12");
});
it("FIV", () => {
  expect(fiv("2026-02-10", 5, "2026-02-10")).toMatchObject({
    fpp: "2026-10-29",
    total: 19,
  });
  expect(fiv("2026-02-10", 3).fpp).toBe("2026-10-31");
});
it("beta", () => {
  expect(beta(500, 1100).percent).toBe(120);
  expect(beta(100, 200).doubling).toBe(48);
  expect(beta(100, 152).alert).toBe(true);
  expect(beta(100, 153).alert).toBe(false);
});
it("eco", () => {
  expect(eco("2026-01-01", "2026-03-05", 56).corrected).toBe(false);
  expect(eco("2026-01-01", "2026-03-05", 55).corrected).toBe(true);
});
it("límites", () => {
  expect(ila(1, 1, 1, 2, 8).result).toBe("Normal");
  expect(discordance(80, 100).level).toBe("amarilla");
  expect(discordance(100, 75).level).toBe("roja");
  expect(imc(64, 1.6)).toBeCloseTo(25);
});
it("RUT", () => {
  expect(rut("12.345.678-5")).toBe("12345678-5");
  expect(rut("12345678-k")).toBe("");
});
it("casos del documento funcional", () => {
  expect(fur("2025-12-20").fpp).toBe("2026-09-26");
  expect(fiv("2026-02-10", 5, "2026-04-10").total).toBe(78);
  expect(beta(500, 1100).doubling).toBeCloseTo(42.2, 1);
  expect(eco("2026-01-01", "2026-05-01", 110).corrected).toBe(false);
  expect(eco("2026-01-01", "2026-05-01", 109).corrected).toBe(true);
  expect(eco("2026-01-01", "2026-08-10", 206).corrected).toBe(true);
  expect(discordance(2400, 1800).percent).toBe(25);
});
