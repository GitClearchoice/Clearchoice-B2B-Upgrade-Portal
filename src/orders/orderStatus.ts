// What a buyer sees about an order's progress. Before it reaches Clearchoice the portal's own status
// applies (waiting for approval, declined, sending); once it's in Unleashed, the sales order's status
// (checked twice a day by default) takes over. In Clearchoice's process "Completed" in Unleashed = dispatched.

export const PORTAL_LABEL: Record<string, string> = {
  "awaiting-approval": "Waiting for approval",
  rejected: "Declined",
  pending: "Sending to Clearchoice",
  failed: "Sending to Clearchoice",
  sent: "Received by Clearchoice",
};

export const UNLEASHED_LABEL: Record<string, string> = {
  Parked: "Received by Clearchoice",
  Placed: "Being processed",
  Backordered: "Backordered",
  Completed: "Dispatched",
  Deleted: "Cancelled",
};

/** Unleashed statuses after which the order doesn't change any more (no more checks). */
export const FINAL_UNLEASHED = ["Completed", "Deleted"];

export type Tone = "neutral" | "info" | "warning" | "success" | "critical";

/**
 * @param delivered when a driver sent a proof of delivery for the order: the final stage, "Delivered",
 * whatever Unleashed says (except a cancelled order, which stays Cancelled).
 */
export function orderStatusView(portal: string, unleashed: string | null | undefined, delivered: Date | null = null): { label: string; tone: Tone } {
  if (portal === "sent" && unleashed === "Deleted") return { label: UNLEASHED_LABEL.Deleted!, tone: "critical" };
  if (delivered && portal === "sent") return { label: "Delivered", tone: "success" };
  if (portal === "sent" && unleashed) {
    const label = UNLEASHED_LABEL[unleashed] ?? unleashed;
    const tone: Tone = unleashed === "Completed" ? "success" : unleashed === "Deleted" ? "critical" : unleashed === "Backordered" ? "warning" : "info";
    return { label, tone };
  }
  const label = PORTAL_LABEL[portal] ?? portal;
  const tone: Tone = portal === "rejected" ? "critical" : portal === "awaiting-approval" ? "warning" : "info";
  return { label, tone };
}

/** Normalises what Unleashed sends ("COMPLETED", " placed ") to its usual spelling. */
export function normaliseUnleashedStatus(raw: string | null | undefined): string | null {
  const s = (raw ?? "").trim();
  if (!s) return null;
  const hit = Object.keys(UNLEASHED_LABEL).find((k) => k.toLowerCase() === s.toLowerCase());
  return hit ?? s;
}

/**
 * Whether the buyer gets an email for this change: only when the order is dispatched or cancelled,
 * once, and not for old orders seen for the first time (e.g. right after this feature goes live).
 */
export function statusEmailFor(
  prev: string | null,
  next: string | null,
  alreadyNotified: string | null,
  placedAt: Date,
  now: Date,
  delivered = false,
): "dispatched" | "cancelled" | null {
  if (!next || next === prev) return null;
  // Already delivered (POD sent, which emailed them): a "dispatched" email afterwards would only confuse.
  const kind = next === "Completed" ? (delivered ? null : "dispatched") : next === "Deleted" ? "cancelled" : null;
  if (!kind || alreadyNotified === next) return null;
  const firstSeen = prev == null;
  if (firstSeen && now.getTime() - placedAt.getTime() > 3 * 86_400_000) return null;
  return kind;
}

/** Hours between status checks: ORDER_STATUS_EVERY_HOURS (1–168), default 12 (twice a day). */
export function statusCheckHours(env: Record<string, string | undefined> = {}): number {
  const n = Number(env.ORDER_STATUS_EVERY_HOURS);
  return Number.isFinite(n) && n >= 1 && n <= 168 ? n : 12;
}
