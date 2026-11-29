// Customer feedback: what a submission must look like (shared by the store and the account page).

export const FEEDBACK_KINDS = {
  problem: "Something's not right",
  suggestion: "Suggestion",
  other: "Other",
} as const;
export type FeedbackKind = keyof typeof FEEDBACK_KINDS;

export const FEEDBACK_STATUSES = { new: "New", in_progress: "In progress", done: "Done" } as const;
export type FeedbackStatus = keyof typeof FEEDBACK_STATUSES;

/** At most this many submissions per person per day (stops accidental repeats and abuse). */
export const FEEDBACK_DAILY_LIMIT = 20;

export class FeedbackError extends Error {}

export interface FeedbackInput {
  kind: FeedbackKind;
  message: string;
  pageUrl: string | null;
}

export function cleanFeedback(raw: unknown, shopHost?: string): FeedbackInput {
  const o = (raw ?? {}) as Record<string, unknown>;
  const kind = String(o.kind ?? "");
  if (!(kind in FEEDBACK_KINDS)) throw new FeedbackError("Choose what your feedback is about");
  const message = String(o.message ?? "").replace(/\r\n/g, "\n").trim().slice(0, 4000);
  if (message.replace(/\s+/g, "").length < 5) throw new FeedbackError("Please tell us a little more");
  return { kind: kind as FeedbackKind, message, pageUrl: cleanPageUrl(o.pageUrl, shopHost) };
}

/** Keeps the page the customer was on, only if it's an http(s) link (and, when given, on the store). */
export function cleanPageUrl(raw: unknown, shopHost?: string): string | null {
  const s = String(raw ?? "").trim().slice(0, 500);
  if (!s) return null;
  try {
    const u = new URL(s);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    if (shopHost && !u.hostname.endsWith(shopHost) && !shopHost.endsWith(u.hostname)) return null;
    return u.toString();
  } catch {
    return null;
  }
}
