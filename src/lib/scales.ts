export const scales = {
  Apgar: [
    "Color",
    "Frecuencia cardíaca",
    "Respuesta refleja",
    "Tono muscular",
    "Respiración",
  ],
  Bishop: ["Dilatación", "Borramiento", "Estación", "Consistencia", "Posición"],
  "Silverman-Andersen": [
    "Disociación toracoabdominal",
    "Tiraje intercostal",
    "Retracción xifoidea",
    "Aleteo nasal",
    "Quejido espiratorio",
  ],
  "Edimburgo EPDS": [
    "Capacidad de reír",
    "Disfrute anticipado",
    "Culpa",
    "Ansiedad",
    "Miedo",
    "Sobrecarga",
    "Insomnio por tristeza",
    "Tristeza",
    "Llanto",
    "Ideas de autolesión",
  ],
  LATCH: [
    "Acople",
    "Deglución audible",
    "Tipo de pezón",
    "Comodidad",
    "Ayuda para sostener",
  ],
};
export type Scale = keyof typeof scales;
export const maxItem = (name: Scale, i: number) =>
  name === "Edimburgo EPDS" || (name === "Bishop" && i < 3) ? 3 : 2;
export function score(name: Scale, values: number[], minute = 1) {
  if (
    values.length !== scales[name].length ||
    values.some((x, i) => !Number.isInteger(x) || x < 0 || x > maxItem(name, i))
  )
    throw Error("Puntajes incompletos o fuera de rango");
  const total = values.reduce((a, b) => a + b, 0);
  const status =
    name === "Silverman-Andersen"
      ? total === 0
        ? "Normal"
        : total < 4
          ? "Leve"
          : total < 7
            ? "Moderado"
            : "Grave"
      : name === "Bishop" && total >= 8
        ? "Favorable"
        : name === "LATCH" && total < 7
          ? "Requiere apoyo"
          : name === "Edimburgo EPDS"
            ? [
                total >= 13 ? "Derivar" : total >= 10 ? "Alerta" : "",
                values[9] > 0
                  ? "Evaluar de inmediato riesgo de autolesión"
                  : "",
              ]
                .filter(Boolean)
                .join(". ")
            : "";
  return {
    score: total,
    text: [
      name + (name === "Apgar" ? " (" + minute + " min)" : ""),
      total + "/" + values.reduce((s, _, i) => s + maxItem(name, i), 0),
      status,
    ]
      .filter(Boolean)
      .join(" · "),
  };
}
