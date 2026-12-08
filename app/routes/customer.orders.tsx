import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import prisma from "../db.server";
import { customerContext, handleCustomer, json } from "../customer-auth.server";
import { openSites } from "../customer-budgets.server";
import { podsForOrders } from "../pod.server";
import { PoError, addPoToOrder } from "../order-po.server";
import { mayAddPo } from "../../src/orders/addPo.ts";
import { orderStatusView } from "../../src/orders/orderStatus.ts";
import { parseDateRange } from "../../src/orders/budget.ts";

// "My orders" on the Company Management page. Trade orders stay Shopify draft orders, so they never show
// in the customer account's own Orders page: this lists them instead, with their progress.
// Site managers see every order for the sites they can order for; the head-office admin sees all open sites.
// GET ?site=<location id>&from=YYYY-MM-DD&to=YYYY-MM-DD&page=<n>
const PAGE = 25;

export const loader = ({ request }: LoaderFunctionArgs) =>
  handleCustomer(request, "orders", async () => {
    const c = await customerContext(request);
    if (!c.buyer) return c.cors(json({ trade: false, problem: c.problem }));
    const b = c.buyer;
    const sites = c.isAdmin
      ? (await openSites(c.shop, c.shopify, b.companyId, c.adminSites)).map((s) => ({ id: s.locationId, name: s.name }))
      : b.sites.map((s) => ({ id: s.id, name: s.name }));
    const url = new URL(request.url);
    const site = sites.find((s) => s.id === url.searchParams.get("site"))?.id ?? null;
    let range;
    try {
      range = parseDateRange(url.searchParams.get("from"), url.searchParams.get("to"));
    } catch (e) {
      return c.cors(json({ error: (e as Error).message }, 400));
    }
    const page = Math.max(0, Math.min(200, Number(url.searchParams.get("page")) || 0));
    const where = {
      shop: c.shop,
      companyId: b.companyId,
      locationId: site ? site : { in: sites.map((s) => s.id) },
      ...(range ? { createdAt: { gte: range.start, lt: range.end } } : {}),
    };
    const [rows, total] = await Promise.all([
      prisma.tradeOrder.findMany({ where, orderBy: { createdAt: "desc" }, skip: page * PAGE, take: PAGE }),
      prisma.tradeOrder.count({ where }),
    ]);
    type Line = { sku: string; title?: string; quantity: number; unitExGst: number; lineExGst: number };
    const pods = await podsForOrders(rows.map((o) => o.id));
    return c.cors(json({
      trade: true,
      isAdmin: c.isAdmin,
      company: b.companyName,
      sites,
      site,
      range: range ? { from: range.from, to: range.to } : null,
      page,
      pageSize: PAGE,
      total,
      orders: rows.map((o) => {
        const podList = pods.get(o.id) ?? [];
        const delivered = podList.length ? new Date(podList[0]!.at) : null;
        const st = orderStatusView(o.status, o.unleashedStatus, delivered);
        return {
          id: o.id,
          placed: o.createdAt.toISOString(),
          site: o.siteName,
          so: o.unleashedOrderNumber,
          reference: o.draftOrderName,
          po: o.poNumber,
          buyer: o.buyerName,
          note: o.note,
          goodsExGst: Number(o.goodsExGst.toString()),
          status: st.label,
          tone: st.tone,
          statusAt: (st.label === "Delivered" && delivered ? delivered : o.unleashedStatusAt ?? o.decidedAt ?? o.createdAt).toISOString(),
          canAddPo: mayAddPo(o, { customerId: b.customerId, isAdmin: c.isAdmin }),
          decision: o.status === "rejected" ? { by: o.approverName, note: o.decisionNote } : null,
          pods: podList,
          lines: (o.lines as unknown as Line[]).map((l) => ({ sku: l.sku, title: l.title ?? l.sku, quantity: l.quantity, unitExGst: l.unitExGst, lineExGst: l.lineExGst })),
        };
      }),
    }));
  });

// POST { action: "po", orderId, po }: add the PO number to a "PO REQUIRED" order (the buyer who placed it, or the admin).
export const action = ({ request }: ActionFunctionArgs) =>
  handleCustomer(request, "orders", async () => {
    const c = await customerContext(request);
    if (!c.buyer) return c.cors(json({ error: "Only trade accounts can do this." }, 403));
    let body: { action?: string; orderId?: string; po?: string };
    try { body = await request.json(); } catch { return c.cors(json({ error: "Bad request" }, 400)); }
    if (body.action !== "po") return c.cors(json({ error: "Unknown action" }, 400));
    try {
      const r = await addPoToOrder(c.shop, c.buyer, c.isAdmin && (!c.adminSites ? true : c.adminSites), String(body.orderId ?? ""), body.po);
      return c.cors(json({ ok: true, ...r }));
    } catch (e) {
      if (e instanceof PoError) return c.cors(json({ error: e.message }, 400));
      throw e;
    }
  });
