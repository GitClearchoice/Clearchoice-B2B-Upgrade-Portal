// Customer feedback: what a submission must look like (shared by the store and the account page).

export const FEEDBACK_KINDS = {
  problem: "Something's not right",
  suggestion: "Suggestion",
  other: "Other",
} as const;
export type FeedbackKind = keyof typeof FEEDBACK_KINDS;

export const FEEDBACK_STATUSES = { new: "New", in_progress: "In progress", done: "Done" } as const;
export type FeedbackStatus = keyof typeof FEEDBACK_STATUSES;

/**
 * Protection against floods (a stuck button, a script, an unhappy customer): limits over the last 24 hours,
 * per person, per company and for the whole store, plus a short wait between one person's messages.
 * Each can be changed with a Render environment variable; 0 turns that limit off.
 */
export interface FeedbackLimits {
  perPerson: number; // FEEDBACK_LIMIT_PER_PERSON
  perCompany: number; // FEEDBACK_LIMIT_PER_COMPANY
  perStore: number; // FEEDBACK_LIMIT_PER_DAY
  gapSeconds: number; // FEEDBACK_MIN_SECONDS_BETWEEN
}
export const DEFAULT_FEEDBACK_LIMITS: FeedbackLimits = { perPerson: 5, perCompany: 20, perStore: 100, gapSeconds: 60 };

export function feedbackLimits(env: Record<string, string | undefined> = {}): FeedbackLimits {
  const n = (v: string | undefined, d: number) => {
    const x = Number(v);
    return v != null && v.trim() !== "" && Number.isInteger(x) && x >= 0 ? x : d;
  };
  const d = DEFAULT_FEEDBACK_LIMITS;
  return {
    perPerson: n(env.FEEDBACK_LIMIT_PER_PERSON, d.perPerson),
    perCompany: n(env.FEEDBACK_LIMIT_PER_COMPANY, d.perCompany),
    perStore: n(env.FEEDBACK_LIMIT_PER_DAY, d.perStore),
    gapSeconds: n(env.FEEDBACK_MIN_SECONDS_BETWEEN, d.gapSeconds),
  };
}

export interface FeedbackUsage {
  person: number; // sent in the last 24 hours
  company: number;
  store: number;
  lastByPerson: Date | null;
}

export type LimitHit = "wait" | "person" | "company" | "store";

/** Which limit (if any) stops one more message now. */
export function feedbackLimitHit(u: FeedbackUsage, l: FeedbackLimits, now: Date): LimitHit | null {
  if (l.gapSeconds && u.lastByPerson && now.getTime() - u.lastByPerson.getTime() < l.gapSeconds * 1000) return "wait";
  if (l.perPerson && u.person >= l.perPerson) return "person";
  if (l.perCompany && u.company >= l.perCompany) return "company";
  if (l.perStore && u.store >= l.perStore) return "store";
  return null;
}

export const LIMIT_MESSAGES: Record<LimitHit, string> = {
  wait: "Thanks, we've just received your feedback. Please wait a minute before sending more.",
  person: "Thanks, you've sent us the most feedback we can take in one day. Please try again tomorrow, or email or call us if it's urgent.",
  company: "Thanks, your company has sent us the most feedback we can take in one day. Please try again tomorrow, or email or call us if it's urgent.",
  store: "Sorry, we can't take more feedback online today. Please try again tomorrow, or email or call us if it's urgent.",
};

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
