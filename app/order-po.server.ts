// "Add PO number" for "PO REQUIRED" orders (rules in src/orders/addPo.ts). Updates the portal record, the
// Shopify draft order and, when it's safe (still Parked and untouched in Unleashed), the Unleashed sales
// order's Customer Reference. Otherwise Clearchoice staff are emailed to enter it in Unleashed.
import prisma from "./db.server";
import { emailer } from "./orders.server";
import { unleashed, updateDraftPo } from "./po-summary.server";
import { PoError, cleanPo, mayAddPo, safeToResend } from "../src/orders/addPo.ts";
import { poAddedEmail } from "../src/email/templates.ts";
import type { BuyerContext } from "../src/b2b/buyer.ts";

export { PoError };

type SoBody = { OrderStatus?: string | null; DeliveryName?: string | null; CustomerRef?: string | null; SalesOrderLines?: { Product?: { ProductCode?: string | null } | null; OrderQuantity?: number | null; UnitPrice?: number | null }[] | null };

export async function addPoToOrder(shop: string, buyer: BuyerContext, isAdmin: boolean, orderId: string, rawPo: unknown) {
  const po = cleanPo(rawPo);
  const order = await prisma.tradeOrder.findFirst({ where: { id: String(orderId), shop, companyId: buyer.companyId } });
  if (!order) throw new PoError("That order couldn't be found");
  if (!mayAddPo(order, { customerId: buyer.customerId, isAdmin })) {
    throw new PoError(isAdmin || order.customerId === buyer.customerId ? "This order already has a PO number" : "Only the person who placed this order or your head-office admin can add its PO number");
  }
  const by = `${buyer.name}${buyer.email ? ` <${buyer.email}>` : ""}`;
  const payload = (order.payload ?? null) as (SoBody & Record<string, unknown>) | null;
  const newPayload = payload ? { ...payload, CustomerRef: po } : null;

  // 1. Portal record (and the stored payload, so a retry or a later send carries the PO).
  await prisma.tradeOrder.update({ where: { id: order.id }, data: { poNumber: po, ...(newPayload ? { payload: newPayload as object } : {}) } });
  // 2. Shopify draft order.
  await updateDraftPo(shop, order.draftOrderId, po, order.draftOrderName);

  // 3. Unleashed (only orders already sent there).
  if (order.status !== "sent") {
    return { message: order.status === "awaiting-approval" ? "PO number added. It goes to Clearchoice with the order once it's approved." : "PO number added. It goes to Clearchoice with the order." };
  }
  let reason = "";
  try {
    const client = unleashed();
    const r = await client.get<{ Items?: SoBody[] } & SoBody>(`/SalesOrders/${order.id}`);
    const current = r.Items ? r.Items[0] ?? null : r;
    if (payload && newPayload && safeToResend(payload, current)) {
      await client.post(`/SalesOrders/${order.id}`, newPayload);
      console.log(`[po] ${order.unleashedOrderNumber ?? order.id}: PO ${po} set in Unleashed (by ${by})`);
      return { message: `PO number added. It's on order ${order.unleashedOrderNumber ?? ""} at Clearchoice too.`.replace("  ", " ") };
    }
    reason = !current ? "the order wasn't found in Unleashed." : (current.OrderStatus ?? "").toLowerCase() !== "parked" ? `the order is already ${current.OrderStatus} in Unleashed.` : "the order has been changed in Unleashed since it was sent.";
    if (current && (current.OrderStatus ?? "").toLowerCase() === "parked") {
      const show = (b: SoBody | null) => JSON.stringify({ DeliveryName: b?.DeliveryName, lines: (b?.SalesOrderLines ?? []).map((l) => [l.Product?.ProductCode, l.OrderQuantity, l.UnitPrice]) });
      console.warn(`[po] ${order.unleashedOrderNumber ?? order.id}: Unleashed differs from what was sent. sent=${show(payload)} now=${show(current)}`);
    }
  } catch (e) {
    console.error(`[po] couldn't update ${order.unleashedOrderNumber ?? order.id} in Unleashed: ${(e as Error).message}`);
    reason = "the portal couldn't update Unleashed automatically.";
  }
  const staff = process.env.STAFF_EMAIL;
  const so = order.unleashedOrderNumber ?? order.id;
  if (staff) {
    const e = poAddedEmail({ companyName: order.companyName, siteName: order.siteName, unleashedOrderNumber: order.unleashedOrderNumber, reference: order.draftOrderName, po, addedBy: by, reason });
    await emailer()
      .send({ to: staff, subject: e.subject, html: e.html, text: e.text, tag: "po-added", replyTo: buyer.email ?? undefined })
      .then(() => console.log(`[po] ${so}: PO ${po} not set in Unleashed (${reason}); staff emailed (${staff})`))
      .catch((err) => console.error(`[po] ${so}: PO ${po} not set in Unleashed (${reason}); staff email FAILED: ${err.message}`));
  } else {
    console.warn(`[po] ${so}: PO ${po} not set in Unleashed (${reason}); no STAFF_EMAIL to tell`);
  }
  return { message: "PO number added. Clearchoice has been sent it to update your order." };
}
