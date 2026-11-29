// Order progress for buyers: twice a day (ORDER_STATUS_EVERY_HOURS, default 12), check the Unleashed sales order status of trade orders
// that are in Unleashed and not finished yet, record it (My orders shows it), and email the buyer when
// an order is dispatched (Completed in Unleashed) or cancelled (Deleted).
import prisma from "./db.server";
import { emailer } from "./orders.server";
import { deliveredAt } from "./delivered.server";
import { unleashed } from "./po-summary.server";
import { UnleashedError } from "../src/unleashed/client.ts";
import { FINAL_UNLEASHED, normaliseUnleashedStatus, statusCheckHours, statusEmailFor } from "../src/orders/orderStatus.ts";
import { orderStatusEmail } from "../src/email/templates.ts";
import type { TradeOrderLine } from "../src/orders/placeOrder.ts";

const LOOK_BACK_DAYS = 120; // orders older than this aren't checked any more
const PER_RUN = 300; // at most this many Unleashed calls per run (oldest check first)

export async function checkOrderStatuses(now = new Date()): Promise<{ checked: number; changed: number; emailed: number }> {
  const orders = await prisma.tradeOrder.findMany({
    where: {
      status: "sent",
      createdAt: { gte: new Date(now.getTime() - LOOK_BACK_DAYS * 86_400_000) },
      OR: [{ unleashedStatus: null }, { unleashedStatus: { notIn: FINAL_UNLEASHED } }],
    },
    orderBy: [{ statusCheckedAt: { sort: "asc", nulls: "first" } }],
    take: PER_RUN,
  });
  if (!orders.length) return { checked: 0, changed: 0, emailed: 0 };
  const client = unleashed();
  const delivered = await deliveredAt(orders.map((o) => o.id));
  let changed = 0;
  let emailed = 0;
  for (const o of orders) {
    let next: string | null;
    try {
      const r = await client.get<{ Items?: { OrderStatus?: string | null }[]; OrderStatus?: string | null }>(`/SalesOrders/${o.id}`);
      const so = r.Items ? r.Items[0] : r;
      next = so ? normaliseUnleashedStatus(so.OrderStatus) : "Deleted";
    } catch (e) {
      if (e instanceof UnleashedError && e.status === 404) next = "Deleted"; // removed from Unleashed
      else {
        console.error(`[order-status] couldn't check ${o.unleashedOrderNumber ?? o.id}: ${(e as Error).message}`);
        await prisma.tradeOrder.update({ where: { id: o.id }, data: { statusCheckedAt: now } });
        continue;
      }
    }
    const prev = o.unleashedStatus;
    const email = statusEmailFor(prev, next, o.statusNotified, o.createdAt, now, delivered.has(o.id));
    await prisma.tradeOrder.update({
      where: { id: o.id },
      data: {
        statusCheckedAt: now,
        ...(next !== prev ? { unleashedStatus: next, unleashedStatusAt: now } : {}),
        ...(email ? { statusNotified: next } : {}),
      },
    });
    if (next !== prev) changed++;
    if (email && o.buyerEmail) {
      const e = orderStatusEmail(
        {
          reference: o.draftOrderName,
          unleashedOrderNumber: o.unleashedOrderNumber,
          companyName: o.companyName,
          siteName: o.siteName,
          poNumber: o.poNumber,
          buyerName: o.buyerName,
          note: o.note,
          goodsExGst: Number(o.goodsExGst.toString()),
          lines: o.lines as unknown as TradeOrderLine[],
        },
        email,
        o.buyerName.split(" ")[0] || o.buyerName,
      );
      await emailer()
        .send({ to: o.buyerEmail, subject: e.subject, html: e.html, text: e.text, tag: `order-${email}` })
        .then(() => emailed++)
        .catch((err) => console.error(`[order-status] email ${o.unleashedOrderNumber ?? o.id}: ${err.message}`));
    }
  }
  return { checked: orders.length, changed, emailed };
}

declare global {
  // eslint-disable-next-line no-var
  var orderStatusTimer: ReturnType<typeof setInterval> | undefined;
}

/**
 * Runs the check when the last one is older than ORDER_STATUS_EVERY_HOURS. Looked at every 30 minutes;
 * the last check time comes from the database, so restarts and deploys don't cause extra Unleashed calls.
 * ORDER_STATUS_DISABLED=1 turns it off.
 */
export function startOrderStatusLoop() {
  if (globalThis.orderStatusTimer || process.env.ORDER_STATUS_DISABLED === "1") return;
  if (!process.env.UNLEASHED_API_ID || !process.env.UNLEASHED_API_KEY) return;
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const last = await prisma.tradeOrder.aggregate({ _max: { statusCheckedAt: true } });
      const lastAt = last._max.statusCheckedAt;
      if (lastAt && Date.now() - lastAt.getTime() < statusCheckHours(process.env) * 3600_000 - 5 * 60_000) return;
      const r = await checkOrderStatuses();
      if (r.checked) console.log(`[order-status] checked ${r.checked}, ${r.changed} changed, ${r.emailed} emailed`);
    } catch (e) {
      console.error(`[order-status] ${(e as Error).message}`);
    } finally {
      running = false;
    }
  };
  globalThis.orderStatusTimer = setInterval(tick, 30 * 60_000);
  setTimeout(tick, 2 * 60_000);
}
