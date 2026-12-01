// "Add PO number" for orders sent as "PO REQUIRED – <name>": the buyer who placed the order or the company's
// head-office admin types the PO later (My orders, or the link in the order email).
import { needsPo } from "../email/templates.ts";

export class PoError extends Error {}

export function cleanPo(raw: unknown): string {
  const po = String(raw ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  if (!po) throw new PoError("Enter the PO number");
  if (needsPo(po) || /^NO PO\b/i.test(po)) throw new PoError("Enter the actual PO number");
  return po;
}

/** Who may add the PO: the person who placed the order, or the company's head-office admin. */
export function mayAddPo(order: { customerId: string; poNumber: string; status: string }, who: { customerId: string; isAdmin: boolean }): boolean {
  if (!needsPo(order.poNumber) || order.status === "rejected") return false;
  return who.isAdmin || order.customerId === who.customerId;
}

type Line = { Product?: { ProductCode?: string | null } | null; OrderQuantity?: number | null; UnitPrice?: number | null };
const key = (lines: Line[] | null | undefined) =>
  (lines ?? []).map((l) => `${(l.Product?.ProductCode ?? "").toUpperCase()}|${Number(l.OrderQuantity ?? 0)}|${Math.round(Number(l.UnitPrice ?? 0) * 100)}`).sort().join(";");

/**
 * Whether the Unleashed order is still exactly as the portal sent it (Parked, same delivery name, same
 * products, quantities and prices). Only then may the portal re-send it with the PO filled in; otherwise
 * staff may have edited it in Unleashed and re-sending could undo their changes, so staff are asked instead.
 */
export function safeToResend(
  sent: { DeliveryName?: string | null; SalesOrderLines?: Line[] | null },
  current: { OrderStatus?: string | null; DeliveryName?: string | null; SalesOrderLines?: Line[] | null } | null,
): boolean {
  if (!current || (current.OrderStatus ?? "").toLowerCase() !== "parked") return false;
  if ((current.DeliveryName ?? "").trim() !== (sent.DeliveryName ?? "").trim()) return false;
  return key(current.SalesOrderLines) === key(sent.SalesOrderLines);
}
