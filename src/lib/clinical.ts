import type { Row } from "./db";
import { diff, today } from "./calculators";
export function risks(c: Record<string, string>) {
  const [s, d] = (c.bp || "").split("/").map(Number);
  const alerts = [];
  if (s >= 140 || d >= 90) alerts.push("PA elevada");
  if (c.heart && (+c.heart < 110 || +c.heart > 160))
    alerts.push("FCF fuera de rango");
  if (
    c.height &&
    ((c.auMin && +c.height < +c.auMin) || (c.auMax && +c.height > +c.auMax))
  )
    alerts.push("AU fuera del rango ingresado");
  if (c.papDue) {
    const n = diff(c.papDue, today());
    alerts.push(n < 0 ? "PAP vencido" : "PAP vence en " + n + " días");
  }
  return alerts;
}
