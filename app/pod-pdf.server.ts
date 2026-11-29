// Proof of delivery PDF: the delivery's details on top, then each photo as large as fits on its own page.
import PDFDocument from "pdfkit";
import prisma from "./db.server";
import { SUPPLIER } from "../src/orders/quote.ts";

const RED = "#e40046";
const when = (d: Date) =>
  d.toLocaleString("en-AU", { timeZone: "Australia/Sydney", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

export async function podPdf(podId: string): Promise<Buffer> {
  const pod = await prisma.pod.findUnique({ where: { id: podId }, include: { photos: { orderBy: { position: "asc" } } } });
  if (!pod) throw new Error("POD not found");
  return new Promise((resolve, reject) => {
    const ref = pod.invoiceNumber ?? pod.salesOrderNumber ?? "";
    const doc = new PDFDocument({ size: "A4", margin: 40, info: { Title: `Proof of delivery ${ref}`, Author: SUPPLIER.name } });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    const left = 40;
    const width = doc.page.width - 80;

    doc.font("Helvetica-Bold").fontSize(14).fillColor("#000").text(SUPPLIER.name, left, 40);
    doc.font("Helvetica").fontSize(9).fillColor("#333");
    for (const l of SUPPLIER.address) doc.text(l);
    doc.text(`Phone ${SUPPLIER.phone}`);
    doc.font("Helvetica-Bold").fontSize(20).fillColor(RED).text("PROOF OF DELIVERY", left, 40, { width, align: "right" });

    const rows: [string, string | null][] = [
      ["Invoice", pod.invoiceNumber],
      ["Sales order", pod.salesOrderNumber],
      ["Customer", pod.customerName ?? pod.customerCode],
      ["Delivered to", pod.deliveryName],
      ["Delivered", `${when(pod.createdAt)} (Sydney time)`],
      ["Driver", pod.driverName],
      ["Driver's note", pod.note],
    ];
    let y = 130;
    for (const [k, v] of rows) {
      if (!v) continue;
      doc.font("Helvetica").fontSize(10).fillColor("#666").text(k, left, y, { width: 110 });
      doc.font("Helvetica-Bold").fillColor("#000").text(v, left + 115, y, { width: width - 115 });
      y = Math.max(doc.y, y + 14) + 4;
    }

    // Photos: the first under the details if it fits nicely, the rest a page each.
    pod.photos.forEach((p, i) => {
      let top = y + 16;
      let height = doc.page.height - 40 - top - 16;
      if (i > 0 || height < 300) {
        doc.addPage();
        top = 40;
        height = doc.page.height - 80 - 16;
      }
      doc.font("Helvetica").fontSize(9).fillColor("#666").text(`Photo ${i + 1} of ${pod.photos.length}`, left, top);
      try {
        doc.image(Buffer.from(p.bytes), left, top + 14, { fit: [width, height], align: "center" });
      } catch {
        doc.fillColor(RED).text("This photo couldn't be shown in the PDF; it's attached to the email.", left, top + 14);
      }
    });
    doc.end();
  });
}
