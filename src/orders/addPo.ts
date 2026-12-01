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
