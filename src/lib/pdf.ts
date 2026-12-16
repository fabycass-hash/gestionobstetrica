import { download, type DB, type Row } from "./db";
import { date, full, money } from "../components/ui";
export function description(r: Row) {
  if (r.folio)
    return (
      "Folio local " +
      r.folio +
      " · " +
      r.service +
      " · " +
      money(r.amount) +
      " · " +
      r.payment
    );
  if (r.drug)
    return [
      r.drug,
      "Vía: " + r.route,
      "Dosis: " + r.dose,
      "Frecuencia: " + r.frequency,
      "Duración: " + r.duration,
      r.text,
    ]
      .filter(Boolean)
      .join("\n");
  return r.text || r.name;
}
export async function pdf(db: DB, r: Row, title: string) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF();
  const clinic = db.clinic[0],
    user = db.users.find((u) => u.id === r.professional_id),
    p = db.patients.find((p) => p.id === r.patient_id)!;
  doc.setFillColor("#0d5559").roundedRect(18, 15, 16, 16, 4, 4, "F");
  doc.setTextColor("#ffffff").text("FR", 22, 25);
  if (clinic?.logo) doc.addImage(clinic.logo, 18, 15, 16, 16);
  doc.setTextColor("#103941").setFontSize(16).text("FR-ObstetriCare", 40, 25);
  let y = 43;
  function line(s: string, size = 12) {
    doc.setFontSize(size);
    for (const text of doc.splitTextToSize(s, 170)) {
      if (y > 275) {
        doc.addPage();
        y = 24;
      }
      doc.text(text, 19, y);
      y += size * 0.65;
    }
  }
  if (clinic)
    line([clinic.name, clinic.rut, clinic.address, clinic.phone].join(" · "));
  line(title + " · " + date(r.date), 17);
  if (r.folio)
    line("BORRADOR LOCAL SIN VALIDEZ TRIBUTARIA · NO ENVIADO AL SII");
  line(
    full(p) +
      " · RUT " +
      (r.rut || p.rut) +
      " · Nacimiento " +
      date(p.birthdate),
  );
  if (r.cie) line("CIE-10: " + r.cie);
  y += 6;
  line(description(r), 14);
  y += 14;
  line(
    [user?.name, user?.specialty, user?.rut, user?.registration]
      .filter(Boolean)
      .join(" · "),
  );
  if (!r.folio) line("Firma: __________________________");
  await download(new Uint8Array(doc.output("arraybuffer")), "pdf");
}
