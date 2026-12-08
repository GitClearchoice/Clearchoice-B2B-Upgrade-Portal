// Proof of delivery: drivers send up to 3 photos against the invoice (or sales order) number on the docket.
// The number is looked up in Unleashed; a trade portal order gets the POD on My orders / Orders and the
// email goes to everyone who can order for that site plus the head-office admin. Other orders: the
// Unleashed customer's email. Nobody to email → Clearchoice staff, so a POD is never lost.
import prisma from "./db.server";
import { emailer, graphqlFor, orderDeps } from "./orders.server";
import { unleashed } from "./po-summary.server";
import { unauthenticated } from "./shopify.server";
import { podPdf } from "./pod-pdf.server";
import { findApprovers, type ShopifyGraphql } from "../src/orders/placeOrder.ts";
import { PodError, checkPhotos, parseDocketNumber, podLinkSig, uniqueEmails } from "../src/pod/pod.ts";
import { podEmail } from "../src/email/templates.ts";

export { PodError };

type UCustomerRef = { CustomerCode?: string; CustomerName?: string | null; Guid?: string | null };
type UInvoice = { InvoiceNumber?: string; InvoiceStatus?: string | null; OrderNumber?: string; SalesOrderNumber?: string; DeliveryName?: string | null; Customer?: UCustomerRef | null };
type USo = { OrderNumber?: string; DeliveryName?: string | null; Customer?: UCustomerRef | null };

export interface Docket {
  invoiceNumber: string | null;
  invoiceStatus: string | null; // Completed, Parked…
  salesOrderNumber: string | null;
  customerCode: string | null;
  /** The Unleashed customer's Guid (read the customer by it: codes with spaces break Unleashed's search). */
  customerGuid: string | null;
  customerName: string | null;
  deliveryName: string | null;
  tradeOrder: { id: string; shop: string; companyId: string; companyName: string; locationId: string; siteName: string } | null;
  previous: number; // PODs already sent for this delivery
}

/** Finds the delivery in Unleashed (and the portal order, if it was one). */
/**
 * A sales order by number, in any status. Portal orders are fetched by their Guid (works for every status);
 * otherwise Unleashed's list is searched, then searched again asking for every open/finished status, because
 * a plain search can leave some out (e.g. Parked), as the invoice search leaves out Parked invoices.
 */
async function findSalesOrder(client: ReturnType<typeof unleashed>, orderNumber: string): Promise<USo | undefined> {
  const mine = await prisma.tradeOrder.findFirst({ where: { unleashedOrderNumber: orderNumber }, select: { id: true } });
  console.log(`[pod] looking up ${orderNumber}: ${mine ? `portal order ${mine.id}` : "not a portal order"}`);
  if (mine) {
    try {
      const r = await client.get<{ Items?: USo[] } & USo>(`/SalesOrders/${mine.id}`);
      const o = r.Items ? r.Items[0] : r;
      console.log(`[pod] ${orderNumber}: by Guid → ${o ? `${o.OrderNumber} (${(o as { OrderStatus?: string }).OrderStatus ?? "?"})` : "nothing"}`);
      if (o && (o.OrderNumber ?? "").toUpperCase() === orderNumber) return o;
    } catch (e) {
      console.warn(`[pod] ${orderNumber}: couldn't read it by Guid: ${(e as Error).message}`);
    }
  }
  // One status per extra search (no commas: Unleashed signs the query string, and some characters break it).
  const search = async (extra: Record<string, string>) => {
    try {
      const items = (await client.get<{ Items?: USo[] }>("/SalesOrders/1", { orderNumber, ...extra })).Items ?? [];
      console.log(`[pod] ${orderNumber}: search ${JSON.stringify(extra)} → ${items.length} result(s)${items.length ? `: ${items.slice(0, 3).map((o) => o.OrderNumber).join(", ")}` : ""}`);
      return items.find((o) => (o.OrderNumber ?? "").toUpperCase() === orderNumber);
    } catch (e) {
      console.warn(`[pod] ${orderNumber}: search ${JSON.stringify(extra)} failed: ${(e as Error).message}`);
      return undefined;
    }
  };
  return (
    (await search({})) ??
    (await search({ orderStatus: "Completed" })) ??
    (await search({ orderStatus: "Parked" })) ??
    (await search({ orderStatus: "Backordered" })) ??
    (await search({ orderStatus: "Placed" }))
  );
}

export async function lookupDocket(raw: unknown): Promise<Docket> {
  const d = parseDocketNumber(raw);
  const client = unleashed();
  // The invoice first (completed, or parked: Unleashed may list only completed ones unless asked), so the
  // POD carries the invoice number; if there's no invoice yet, the sales order with the same digits.
  const findInvoice = async (number: string, extra: Record<string, string>) =>
    ((await client.get<{ Items?: UInvoice[] }>("/Invoices/1", { invoiceNumber: number, ...extra })).Items ?? [])
      .find((i) => (i.InvoiceNumber ?? "").toUpperCase() === number);
  // Padded numbers first (made in Unleashed), then the short ones (retail orders from Shopify, e.g. SO-2407).
  const tries = [{ invoiceNumber: d.invoiceNumber, orderNumber: d.orderNumber }, ...(d.short ? [d.short] : [])];
  let src: UInvoice | USo | undefined;
  let inv: UInvoice | undefined;
  let invoiceNumber: string | null = null;
  let so: string | null = null;
  // Typed "SO-2400" exactly: that retail sales order first. Otherwise invoice SI-00002400 (a different, older
  // order with the same digits) would win. Short retail numbers are far below the padded trade ones.
  if (d.typed === "order" && d.short) {
    src = await findSalesOrder(client, d.short.orderNumber);
    if (src) so = d.short.orderNumber;
  }
  for (const t of src ? [] : tries) {
    inv = (await findInvoice(t.invoiceNumber, {})) ?? (await findInvoice(t.invoiceNumber, { invoiceStatus: "Parked" }));
    if (inv) {
      src = inv;
      invoiceNumber = t.invoiceNumber;
      so = inv.OrderNumber ?? inv.SalesOrderNumber ?? t.orderNumber;
      break;
    }
    src = await findSalesOrder(client, t.orderNumber);
    if (src) {
      so = t.orderNumber;
      break;
    }
  }
  if (!src) {
    const typed = d.short ? ` (also tried ${d.short.orderNumber})` : "";
    throw new PodError(`No invoice ${d.invoiceNumber} or sales order ${d.orderNumber}${typed} was found in Unleashed. Check the number on the docket.`);
  }
  if (!src) throw new PodError("Not found");
  const order = so ? await prisma.tradeOrder.findFirst({ where: { unleashedOrderNumber: so }, orderBy: { createdAt: "desc" } }) : null;
  const previous = await prisma.pod.count({
    where: { OR: [...(invoiceNumber ? [{ invoiceNumber }] : []), ...(so ? [{ salesOrderNumber: so }] : [])] },
  });
  return {
    invoiceNumber,
    invoiceStatus: inv?.InvoiceStatus ?? null,
    salesOrderNumber: so,
    customerCode: src.Customer?.CustomerCode ?? null,
    customerGuid: src.Customer?.Guid ?? null,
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

const SITE_BY_NAME = `#graphql
  query PodSiteByName($q: String!) {
    companyLocations(first: 25, query: $q) {
      nodes {
        id
        name
        code: metafield(namespace: "unleashed", key: "customer_code") { value }
        company { id code: metafield(namespace: "unleashed", key: "customer_code") { value } }
      }
    }
  }`;

const COMPANY_BY_CODE = `#graphql
  query PodCompany($q: String!) { companies(first: 5, query: $q) { nodes { id code: metafield(namespace: "unleashed", key: "customer_code") { value } } } }`;

const norm = (x: string | null | undefined) => (x ?? "").replace(/\s+/g, " ").trim().toLowerCase();

/**
 * For a delivery that wasn't a portal order: the portal people for its customer, if that customer is set up in
 * the portal. The site (matched by delivery name and Unleashed code) → its site managers and head-office
 * admins; just the company → its head-office admins.
 */
async function portalPeopleFor(shopify: ShopifyGraphql, code: string, deliveryName: string | null): Promise<string[]> {
  type Loc = { id: string; name: string; code: { value: string } | null; company: { id: string; code: { value: string } | null } };
  if (deliveryName) {
    const d = await shopify<{ companyLocations: { nodes: Loc[] } }>(SITE_BY_NAME, { q: `name:"${deliveryName.replace(/["\\]/g, " ")}"` });
    const loc = d.companyLocations.nodes.find((l) => norm(l.name) === norm(deliveryName) && (l.code?.value ?? l.company.code?.value) === code);
    if (loc) {
      const [managers, admins] = await Promise.all([siteManagerEmails(shopify, loc.id), findApprovers(orderDeps(shopify), loc.company.id, loc.id)]);
      return uniqueEmails([...managers, ...admins.map((a) => a.email)]);
    }
  }
  const c = await shopify<{ companies: { nodes: { id: string; code: { value: string } | null }[] } }>(COMPANY_BY_CODE, { q: `external_id:"${code.replace(/\s+/g, "_").replace(/["\\]/g, "")}"` });
  const company = c.companies.nodes.find((n) => n.code?.value === code);
  if (!company) return [];
  return uniqueEmails((await findApprovers(orderDeps(shopify), company.id)).map((a) => a.email));
}

/** The Unleashed customer's email(s): the customer record, else its contacts. */
async function unleashedCustomerEmails(guid: string | null, code: string): Promise<string[]> {
  const client = unleashed();
  type UCust = { CustomerCode?: string; Email?: string | null; EmailCC?: string | null };
  let cust: UCust | undefined;
  if (guid) {
    const r = await client.get<{ Items?: UCust[] } & UCust>(`/Customers/${guid}`);
    cust = r.Items ? r.Items[0] : r;
  } else {
    cust = ((await client.get<{ Items?: UCust[] }>("/Customers/1", { customerCode: code })).Items ?? []).find((c) => c.CustomerCode === code);
  }
  const main = uniqueEmails([cust?.Email, ...(cust?.EmailCC ?? "").split(/[,;\s]+/)]);
  if (main.length || !guid) return main;
  try {
    const r = await client.get<{ Items?: { EmailAddress?: string | null; Email?: string | null }[] }>(`/Customers/${guid}/Contacts`);
    return uniqueEmails((r.Items ?? []).map((x) => x.EmailAddress ?? x.Email));
  } catch {
    return [];
  }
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

export async function createPod(input: { docket: unknown; driverName: unknown; note: unknown; photos: Uint8Array[] }) {
  const driverName = String(input.driverName ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  if (!driverName) throw new PodError("Enter your name");
  const photos = checkPhotos(input.photos);
  const d = await lookupDocket(input.docket);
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

  const customers = await customerRecipients(d, shop);
  const toStaff = !customers.length;
  // Clearchoice always gets a copy too (POD_COPY_TO: comma-separated addresses).
  const to = uniqueEmails([...(toStaff ? [process.env.STAFF_EMAIL] : customers), ...staffCopies()]);
  const sent = await sendPodEmail(pod.id, to, { toStaff });
  const ref = d.invoiceNumber ?? d.salesOrderNumber ?? "delivery";
  return { id: pod.id, reference: ref, deliveryName: d.deliveryName, customerName: d.customerName, emailed: sent.length, toStaff };
}

const staffCopies = () => (process.env.POD_COPY_TO ?? "").split(/[,;\s]+/);

/** Clearchoice's own addresses (STAFF_EMAIL and POD_COPY_TO), lower case. */
function staffAddresses(): Set<string> {
  return new Set(uniqueEmails([process.env.STAFF_EMAIL, ...staffCopies()]).map((e) => e.toLowerCase()));
}

/** The customer's people to email for this delivery (none found = empty). */
async function customerRecipients(d: Docket, shop: string): Promise<string[]> {
  let to: string[] = [];
  try {
    if (d.tradeOrder) {
      const { admin } = await unauthenticated.admin(shop);
      const shopify = graphqlFor(admin);
      const [managers, admins] = await Promise.all([siteManagerEmails(shopify, d.tradeOrder.locationId), findApprovers(orderDeps(shopify), d.tradeOrder.companyId, d.tradeOrder.locationId)]);
      to = uniqueEmails([...managers, ...admins.map((a) => a.email)]);
    } else if (d.customerCode) {
      try {
        const { admin } = await unauthenticated.admin(shop);
        to = await portalPeopleFor(graphqlFor(admin), d.customerCode, d.deliveryName);
      } catch (e) {
        console.warn(`[pod] portal lookup for ${d.customerCode}: ${(e as Error).message}`);
      }
      if (!to.length) to = await unleashedCustomerEmails(d.customerGuid, d.customerCode);
      console.log(`[pod] ${d.invoiceNumber ?? d.salesOrderNumber} (${d.customerCode}, ${d.deliveryName ?? "no delivery name"}): customer emails ${to.length ? to.join(", ") : "none found"}`);
    }
  } catch (e) {
    console.error(`[pod] couldn't work out who to email for ${d.invoiceNumber ?? d.salesOrderNumber}: ${(e as Error).message}`);
  }
  return to;
}

/** Emails a saved POD (details, PDF and photos) to each address; records who it reached. Returns them. */
async function sendPodEmail(podId: string, to: string[], opts: { toStaff?: boolean } = {}): Promise<string[]> {
  const pod = await prisma.pod.findUnique({ where: { id: podId }, include: { photos: { orderBy: { position: "asc" } } } });
  if (!pod) throw new PodError("That proof of delivery can't be found");
  const ref = pod.invoiceNumber ?? pod.salesOrderNumber ?? "delivery";
  const pdf = await podPdf(pod.id);
  const e = podEmail({
    reference: [pod.invoiceNumber && `Invoice ${pod.invoiceNumber}`, pod.salesOrderNumber && `Order ${pod.salesOrderNumber}`].filter(Boolean).join(" · "),
    customerName: pod.customerName,
    deliveryName: pod.deliveryName,
    deliveredAt: pod.createdAt,
    driverName: pod.driverName,
    note: pod.note,
    photoCount: pod.photos.length,
    pdfUrl: podPdfUrl(pod.id, 365),
    staffNote: opts.toStaff ? "No customer email was found for this delivery, so it's been sent to Clearchoice." : null,
  });
  const attachments = [
    { name: `POD-${ref}.pdf`, contentType: "application/pdf", content: pdf },
    ...pod.photos.map((p, i) => ({ name: `POD-${ref}-photo-${i + 1}.${p.mime === "image/png" ? "png" : p.mime === "image/webp" ? "webp" : "jpg"}`, contentType: p.mime, content: new Uint8Array(p.bytes) })),
  ];
  // Postmark allows 10 MB a message, counted after base64 (a third bigger): if the files are too big, send the
  // PDF link only.
  const size = attachments.reduce((n, a) => n + a.content.length, 0);
  if (size >= 7 * 1024 * 1024) console.warn(`[pod] ${ref}: files are ${Math.round(size / 1024)} KB, too big to attach; emailing the PDF link only`);
  const sent: string[] = [];
  for (const addr of to) {
    try {
      await emailer().send({ to: addr, subject: e.subject, html: e.html, text: e.text, tag: "pod", attachments: size < 7 * 1024 * 1024 ? attachments : [] });
      sent.push(addr);
    } catch (err) {
      console.error(`[pod] email to ${addr}: ${(err as Error).message}`);
    }
  }
  const before = (pod.emailedTo as string[] | null) ?? [];
  await prisma.pod.update({ where: { id: pod.id }, data: { emailedTo: uniqueEmails([...before, ...sent]) } });
  return sent;
}

/** Whether a POD has reached anyone outside Clearchoice. */
export function reachedCustomer(emailedTo: string[]): boolean {
  const staff = staffAddresses();
  return emailedTo.some((e) => !staff.has(e.toLowerCase()));
}

/**
 * Sends a POD again to the customer's people (worked out afresh; not Clearchoice's copies, and not anyone it
 * already reached). For PODs sent before the customer could be emailed.
 */
export async function resendPodToCustomer(podId: string): Promise<{ reference: string; sent: string[]; found: number }> {
  const pod = await prisma.pod.findUnique({ where: { id: podId }, select: { shop: true, invoiceNumber: true, salesOrderNumber: true, emailedTo: true } });
  if (!pod) throw new PodError("That proof of delivery can't be found");
  const reference = pod.invoiceNumber ?? pod.salesOrderNumber ?? "delivery";
  const d = await lookupDocket(pod.invoiceNumber ?? pod.salesOrderNumber);
  const already = new Set(((pod.emailedTo as string[] | null) ?? []).map((e) => e.toLowerCase()));
  const staff = staffAddresses();
  const customers = (await customerRecipients(d, pod.shop)).filter((e) => !staff.has(e.toLowerCase()));
  const to = customers.filter((e) => !already.has(e.toLowerCase()));
  const sent = to.length ? await sendPodEmail(podId, to) : [];
  console.log(`[pod] resend ${reference}: customer emails ${customers.join(", ") || "none found"}; sent to ${sent.join(", ") || "nobody"}`);
  return { reference, sent, found: customers.length };
}

let resendAllRunning = false;

/** Resends, one at a time in the background, every POD of the shop that hasn't reached a customer. */
export async function resendAllToCustomers(shop: string): Promise<{ started: boolean; count: number }> {
  const pods = await prisma.pod.findMany({ where: { shop }, orderBy: { createdAt: "asc" }, select: { id: true, emailedTo: true } });
  const todo = pods.filter((p) => !reachedCustomer((p.emailedTo as string[] | null) ?? [])).map((p) => p.id);
  if (resendAllRunning || !todo.length) return { started: false, count: todo.length };
  resendAllRunning = true;
  void (async () => {
    let reached = 0;
    try {
      for (const id of todo) {
        try {
          if ((await resendPodToCustomer(id)).sent.length) reached++;
        } catch (e) {
          console.error(`[pod] resend ${id}: ${(e as Error).message}`);
        }
      }
    } finally {
      resendAllRunning = false;
      console.log(`[pod] resend all: ${reached} of ${todo.length} reached a customer`);
    }
  })();
  return { started: true, count: todo.length };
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
