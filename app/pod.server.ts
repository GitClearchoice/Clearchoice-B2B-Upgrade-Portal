// Proof of delivery: drivers send up to 3 photos against the invoice (or sales order) number on the docket.
// The number is looked up in Unleashed; a trade portal order gets the POD on My orders / Orders and the
// email goes to everyone who can order for that site plus the head-office admin. Other orders: the
// Unleashed customer's email. Nobody to email → Clearchoice staff, so a POD is never lost.
import prisma from "./db.server";
import { emailer, graphqlFor, orderDeps } from "./orders.server";
import { unleashed } from "./po-summary.server";
import { unauthenticated } from "./shopify.server";
import { podPdf } from "./pod-pdf.server";
import { findApprover, type ShopifyGraphql } from "../src/orders/placeOrder.ts";
import { PodError, checkPhotos, parseDocketNumber, podLinkSig, uniqueEmails } from "../src/pod/pod.ts";
import { podEmail } from "../src/email/templates.ts";

export { PodError };

type UInvoice = { InvoiceNumber?: string; InvoiceStatus?: string | null; OrderNumber?: string; SalesOrderNumber?: string; DeliveryName?: string | null; Customer?: { CustomerCode?: string; CustomerName?: string | null } | null };
type USo = { OrderNumber?: string; DeliveryName?: string | null; Customer?: { CustomerCode?: string; CustomerName?: string | null } | null };

export interface Docket {
  invoiceNumber: string | null;
  invoiceStatus: string | null; // Completed, Parked…
  salesOrderNumber: string | null;
  customerCode: string | null;
  customerName: string | null;
  deliveryName: string | null;
  tradeOrder: { id: string; shop: string; companyId: string; companyName: string; locationId: string; siteName: string } | null;
  previous: number; // PODs already sent for this delivery
}

/** Finds the delivery in Unleashed (and the portal order, if it was one). */
export async function lookupDocket(raw: unknown, as: "invoice" | "order" = "invoice"): Promise<Docket> {
  const d = parseDocketNumber(raw, as);
  const client = unleashed();
  let invoiceNumber: string | null = null;
  let so: string | null = null;
  let src: UInvoice | USo | undefined;
  if (d.kind === "invoice") {
    // Completed and parked invoices: Unleashed may list only completed ones unless asked for parked.
    const find = async (extra: Record<string, string>) =>
      ((await client.get<{ Items?: UInvoice[] }>("/Invoices/1", { invoiceNumber: d.number, ...extra })).Items ?? [])
        .find((i) => (i.InvoiceNumber ?? "").toUpperCase() === d.number);
    src = (await find({})) ?? (await find({ invoiceStatus: "Parked" }));
    if (!src) throw new PodError(`Invoice ${d.number} wasn't found in Unleashed. Check the number on the docket.`);
    invoiceNumber = d.number;
    so = (src as UInvoice).OrderNumber ?? (src as UInvoice).SalesOrderNumber ?? null;
  } else {
    const r = await client.get<{ Items?: USo[] }>("/SalesOrders/1", { orderNumber: d.number });
    src = (r.Items ?? []).find((o) => (o.OrderNumber ?? "").toUpperCase() === d.number);
    if (!src) throw new PodError(`Sales order ${d.number} wasn't found in Unleashed. Check the number on the docket.`);
    so = d.number;
  }
  const order = so ? await prisma.tradeOrder.findFirst({ where: { unleashedOrderNumber: so }, orderBy: { createdAt: "desc" } }) : null;
  const previous = await prisma.pod.count({
    where: { OR: [...(invoiceNumber ? [{ invoiceNumber }] : []), ...(so ? [{ salesOrderNumber: so }] : [])] },
  });
  return {
    invoiceNumber,
    invoiceStatus: d.kind === "invoice" ? (src as UInvoice).InvoiceStatus ?? null : null,
    salesOrderNumber: so,
    customerCode: src.Customer?.CustomerCode ?? null,
    customerName: src.Customer?.CustomerName ?? order?.companyName ?? null,
    deliveryName: src.DeliveryName ?? order?.siteName ?? null,
    tradeOrder: order ? { id: order.id, shop: order.shop, companyId: order.companyId, companyName: order.companyName, locationId: order.locationId, siteName: order.siteName } : null,
    previous,
  };
}

const SITE_PEOPLE = `#graphql
  query PodSitePeople($id: ID!, $after: String) {
    companyLocation(id: $id) {
      roleAssignments(first: 100, after: $after) {
        nodes { companyContact { customer { defaultEmailAddress { emailAddress } } } }
        pageInfo { hasNextPage endCursor }
      }
    }
  }`;

/** Emails of everyone who can order for the site. */
async function siteManagerEmails(shopify: ShopifyGraphql, locationId: string): Promise<string[]> {
  const out: string[] = [];
  let after: string | null = null;
  for (let i = 0; i < 10; i++) {
    const d: { companyLocation: { roleAssignments: { nodes: { companyContact: { customer: { defaultEmailAddress: { emailAddress: string } | null } | null } | null }[]; pageInfo: { hasNextPage: boolean; endCursor: string } } } | null } =
      await shopify(SITE_PEOPLE, { id: locationId, after });
    const ra = d.companyLocation?.roleAssignments;
    if (!ra) break;
    for (const n of ra.nodes) out.push(n.companyContact?.customer?.defaultEmailAddress?.emailAddress ?? "");
    if (!ra.pageInfo.hasNextPage) break;
    after = ra.pageInfo.endCursor;
  }
  return out;
}

async function defaultShop(): Promise<string> {
  if (process.env.POD_SHOP) return process.env.POD_SHOP;
  const s = await prisma.session.findFirst({ where: { isOnline: false }, select: { shop: true } });
  if (!s) throw new Error("The app isn't installed on a store");
  return s.shop;
}

/** Signed link to the POD's PDF (in emails: valid a year; on the account page: a day). */
export function podPdfUrl(podId: string, days: number): string | null {
  const appUrl = process.env.SHOPIFY_APP_URL;
  const secret = process.env.SHOPIFY_API_SECRET;
  if (!appUrl || !secret) return null;
  const exp = Math.floor(Date.now() / 1000) + days * 86_400;
  return `${appUrl.replace(/\/$/, "")}/pod/file/${podId}?exp=${exp}&sig=${podLinkSig(secret, podId, exp)}`;
}

export async function createPod(input: { docket: unknown; kind?: unknown; driverName: unknown; note: unknown; photos: Uint8Array[] }) {
  const driverName = String(input.driverName ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  if (!driverName) throw new PodError("Enter your name");
  const photos = checkPhotos(input.photos);
  const d = await lookupDocket(input.docket, input.kind === "order" ? "order" : "invoice");
  const shop = d.tradeOrder?.shop ?? (await defaultShop());

  const pod = await prisma.pod.create({
    data: {
      shop,
      invoiceNumber: d.invoiceNumber,
      salesOrderNumber: d.salesOrderNumber,
      tradeOrderId: d.tradeOrder?.id ?? null,
      customerCode: d.customerCode,
      customerName: d.customerName,
      deliveryName: d.deliveryName,
      driverName,
      note: String(input.note ?? "").trim().slice(0, 500) || null,
      photos: { create: photos.map((p, i) => ({ position: i + 1, mime: p.mime, bytes: Buffer.from(p.bytes) })) },
    },
  });

  // Who to tell.
  let to: string[] = [];
  try {
    if (d.tradeOrder) {
      const { admin } = await unauthenticated.admin(shop);
      const shopify = graphqlFor(admin);
      const [managers, approver] = await Promise.all([siteManagerEmails(shopify, d.tradeOrder.locationId), findApprover(orderDeps(shopify), d.tradeOrder.companyId)]);
      to = uniqueEmails([...managers, approver && !approver.isStaff ? approver.email : null]);
    } else if (d.customerCode) {
      const r = await unleashed().get<{ Items?: { CustomerCode?: string; Email?: string | null }[] }>("/Customers/1", { customerCode: d.customerCode });
      to = uniqueEmails([(r.Items ?? []).find((c) => c.CustomerCode === d.customerCode)?.Email]);
    }
  } catch (e) {
    console.error(`[pod] couldn't work out who to email for ${d.invoiceNumber ?? d.salesOrderNumber}: ${(e as Error).message}`);
  }
  const toStaff = !to.length;
  if (toStaff) to = uniqueEmails([process.env.STAFF_EMAIL]);

  const ref = d.invoiceNumber ?? d.salesOrderNumber ?? "delivery";
  const pdf = await podPdf(pod.id);
  const e = podEmail({
    reference: [d.invoiceNumber && `Invoice ${d.invoiceNumber}`, d.salesOrderNumber && `Order ${d.salesOrderNumber}`].filter(Boolean).join(" · "),
    customerName: d.customerName,
    deliveryName: d.deliveryName,
    deliveredAt: pod.createdAt,
    driverName,
    note: pod.note,
    photoCount: photos.length,
    pdfUrl: podPdfUrl(pod.id, 365),
    staffNote: toStaff ? "No customer email was found for this delivery, so it's been sent to Clearchoice." : null,
  });
  const attachments = [
    { name: `POD-${ref}.pdf`, contentType: "application/pdf", content: pdf },
    ...photos.map((p, i) => ({ name: `POD-${ref}-photo-${i + 1}.${p.mime === "image/png" ? "png" : p.mime === "image/webp" ? "webp" : "jpg"}`, contentType: p.mime, content: p.bytes })),
  ];
  // Postmark allows 10 MB a message: if the photos are too big, send the PDF link only.
  const size = attachments.reduce((n, a) => n + a.content.length, 0);
  const sent: string[] = [];
  for (const addr of to) {
    try {
      await emailer().send({ to: addr, subject: e.subject, html: e.html, text: e.text, tag: "pod", attachments: size < 9 * 1024 * 1024 ? attachments : [] });
      sent.push(addr);
    } catch (err) {
      console.error(`[pod] email to ${addr}: ${(err as Error).message}`);
    }
  }
  await prisma.pod.update({ where: { id: pod.id }, data: { emailedTo: sent } });
  return { id: pod.id, reference: ref, deliveryName: d.deliveryName, customerName: d.customerName, emailed: sent.length, toStaff };
}

/** PODs for the given portal orders (for My orders / Orders). */
export async function podsForOrders(orderIds: string[]) {
  if (!orderIds.length) return new Map<string, { id: string; at: string; url: string | null; photos: number }[]>();
  const rows = await prisma.pod.findMany({
    where: { tradeOrderId: { in: orderIds } },
    orderBy: { createdAt: "asc" },
    select: { id: true, tradeOrderId: true, createdAt: true, _count: { select: { photos: true } } },
  });
  const out = new Map<string, { id: string; at: string; url: string | null; photos: number }[]>();
  for (const r of rows) {
    const list = out.get(r.tradeOrderId!) ?? [];
    list.push({ id: r.id, at: r.createdAt.toISOString(), url: podPdfUrl(r.id, 1), photos: r._count.photos });
    out.set(r.tradeOrderId!, list);
  }
  return out;
}
