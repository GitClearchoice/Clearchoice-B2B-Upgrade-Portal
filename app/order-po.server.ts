// "Add PO number" for "PO REQUIRED" orders (rules in src/orders/addPo.ts). Updates the portal record (and the
// stored payload, so an unsent order carries it) and the Shopify draft order. Orders already in Unleashed:
// Clearchoice staff are emailed to enter it as the Customer Reference (Unleashed's API can't edit them).
import prisma from "./db.server";
import { emailer } from "./orders.server";
import { updateDraftPo } from "./po-summary.server";
import { PoError, cleanPo, mayAddPo } from "../src/orders/addPo.ts";
import { poAddedEmail } from "../src/email/templates.ts";
import type { BuyerContext } from "../src/b2b/buyer.ts";

export { PoError };

type SoBody = { CustomerRef?: string | null };

/** @param admin true for a head-office admin of every site, or the sites a head-office admin looks after. */
export async function addPoToOrder(shop: string, buyer: BuyerContext, admin: boolean | string[], orderId: string, rawPo: unknown) {
  const po = cleanPo(rawPo);
  const order = await prisma.tradeOrder.findFirst({ where: { id: String(orderId), shop, companyId: buyer.companyId } });
  if (!order) throw new PoError("That order couldn't be found");
  const isAdmin = admin === true || (Array.isArray(admin) && admin.includes(order.locationId));
  if (!mayAddPo(order, { customerId: buyer.customerId, isAdmin })) {
    throw new PoError(isAdmin || order.customerId === buyer.customerId ? "This order already has a PO number" : "Only the person who placed this order or your head-office admin can add its PO number");
  }
  const by = `${buyer.name}${buyer.email ? ` <${buyer.email}>` : ""}`;
  const payload = (order.payload ?? null) as (SoBody & Record<string, unknown>) | null;
  const newPayload = payload ? { ...payload, CustomerRef: po } : null;

  // 1. Portal record (and the stored payload, so a retry or a later send carries the PO).
  await prisma.tradeOrder.update({
    where: { id: order.id },
    data: { poNumber: po, ...(newPayload ? { payload: newPayload as object } : {}), ...(order.status === "sent" ? { poGivenAt: new Date() } : {}) },
  });
  // 2. Shopify draft order.
  await updateDraftPo(shop, order.draftOrderId, po, order.draftOrderName);

  // 3. Unleashed (only orders already sent there).
  if (order.status !== "sent") {
    return { message: order.status === "awaiting-approval" ? "PO number added. It goes to Clearchoice with the order once it's approved." : "PO number added. It goes to Clearchoice with the order." };
  }
  // Unleashed's API can't change a sales order once it exists ("…already exists. … update is not supported",
  // tested 1 Dec 2026), so staff enter the PO as the Customer Reference in Unleashed.
  const reason = "Unleashed doesn't allow the portal to change an existing sales order.";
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
  return { message: "PO number added. Clearchoice has been sent it to put on your order." };
}
