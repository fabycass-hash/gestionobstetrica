const day = 86400000;
export function today(d = new Date()) {
  return new Date(+d - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
}
export function add(date: string, n: number) {
  return new Date(Date.parse(date) + n * day).toISOString().slice(0, 10);
}
export function diff(a: string, b: string) {
  return (Date.parse(a) - Date.parse(b)) / day;
}
export function age(birth: string, now = today()) {
  return (
    +now.slice(0, 4) -
    +birth.slice(0, 4) -
    Number(now.slice(5) < birth.slice(5))
  );
}
export function fur(start: string, now = today()) {
  const total = diff(now, start);
  return {
    total,
    weeks: Math.floor(total / 7),
    days: total % 7,
    fpp: add(start, 280),
  };
}
export function naegele(start: string) {
  const d = new Date(add(start, 7));
  const n = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - 3);
  d.setUTCDate(
    Math.min(
      n,
      new Date(
        Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0),
      ).getUTCDate(),
    ),
  );
  d.setUTCFullYear(d.getUTCFullYear() + 1);
  return d.toISOString().slice(0, 10);
}
export const fiv = (date: string, embryo: 3 | 5, now = today()) =>
  fur(add(date, -14 - embryo), now);
export function eco(start: string, date: string, days: number, now = today()) {
  const corrected =
    Math.abs(diff(date, start) - days) > (days < 98 ? 7 : days < 196 ? 10 : 14);
  return { ...fur(corrected ? add(date, -days) : start, now), corrected };
}
export function beta(a: number, b: number) {
  if (a <= 0 || b < 0) throw Error("Valores no válidos");
  const percent = ((b - a) / a) * 100;
  return {
    percent,
    doubling: b > a ? (48 * Math.LN2) / Math.log(b / a) : null,
    alert: percent < 53,
  };
}
export function ila(
  a: number,
  b: number,
  c: number,
  d: number,
  pocket: number,
) {
  const total = a + b + c + d;
  return {
    total,
    result:
      total < 5 ? "Oligohidramnios" : total > 25 ? "Polihidramnios" : "Normal",
    normal: pocket >= 2 && pocket <= 8,
  };
}
export function discordance(a: number, b: number) {
  if (Math.min(a, b) <= 0) throw Error("Pesos no válidos");
  const percent = (Math.abs(a - b) / Math.max(a, b)) * 100;
  return {
    percent,
    level: percent >= 25 ? "roja" : percent >= 20 ? "amarilla" : "sin alerta",
  };
}
export const imc = (kg: number, m: number) => kg / m ** 2;
export function rut(value: string) {
  const clean = value.replace(/[.\s-]/g, "").toUpperCase();
  if (!/^[1-9]\d{6,7}[\dK]$/.test(clean)) return "";
  const body = clean.slice(0, -1);
  const sum = [...body]
    .reverse()
    .reduce((s, c, i) => s + Number(c) * (2 + (i % 6)), 0);
  return clean.at(-1) === "0K987654321"[sum % 11]
    ? body + "-" + clean.at(-1)
    : "";
}
