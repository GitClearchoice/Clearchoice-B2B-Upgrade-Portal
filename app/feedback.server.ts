// Customer feedback: saved for the app's Feedback page and emailed to Clearchoice staff
// (FEEDBACK_EMAIL if set, else STAFF_EMAIL), with Reply-To set to the customer.
import prisma from "./db.server";
import { emailer } from "./orders.server";
import { feedbackEmail } from "../src/email/templates.ts";
import {
  FEEDBACK_DAILY_LIMIT,
  FEEDBACK_KINDS,
  FEEDBACK_STATUSES,
  FeedbackError,
  cleanFeedback,
  type FeedbackStatus,
} from "../src/b2b/feedback.ts";
import type { BuyerContext } from "../src/b2b/buyer.ts";

export { FeedbackError };

/** The app's Feedback page in the Shopify admin. */
export function feedbackAdminUrl(shop: string, id?: string) {
  const key = process.env.SHOPIFY_API_KEY;
  if (!key) return null;
  return `https://admin.shopify.com/store/${shop.replace(/\.myshopify\.com$/, "")}/apps/${key}/app/feedback${id ? `?id=${id}` : ""}`;
}

const ACCOUNT_VIEWS = ["Site budgets", "Site managers", "Shopping lists"];

export async function createFeedback(shop: string, buyer: BuyerContext, raw: unknown, source: "store" | "account") {
  const f = cleanFeedback(raw);
  if (source === "account") {
    // Customer account page: where they were is the page's view, not a link.
    const view = String((raw as { page?: unknown } | null)?.page ?? "");
    f.pageUrl = `Company Management${ACCOUNT_VIEWS.includes(view) ? ` › ${view}` : ""}`;
  }
  const since = new Date(Date.now() - 24 * 3600_000);
  const recent = await prisma.feedback.count({ where: { shop, customerName: buyer.name, customerEmail: buyer.email, createdAt: { gte: since } } });
  if (recent >= FEEDBACK_DAILY_LIMIT) throw new FeedbackError("Thanks, we've had a lot of feedback from you today. Please email us instead.");
  const row = await prisma.feedback.create({
    data: {
      shop,
      kind: f.kind,
      message: f.message,
      pageUrl: f.pageUrl,
      source,
      customerName: buyer.name,
      customerEmail: buyer.email,
      companyId: buyer.companyId,
      companyName: buyer.companyName,
      siteName: buyer.site.name,
    },
  });
  const to = process.env.FEEDBACK_EMAIL || process.env.STAFF_EMAIL;
  if (to) {
    const e = feedbackEmail({
      kindLabel: FEEDBACK_KINDS[f.kind],
      message: f.message,
      customerName: buyer.name,
      customerEmail: buyer.email,
      companyName: buyer.companyName,
      siteName: buyer.site.name,
      pageUrl: f.pageUrl,
      source: source === "store" ? "Store (Feedback button)" : "Customer account (Company Management)",
      adminUrl: feedbackAdminUrl(shop, row.id),
    });
    await emailer()
      .send({ to, subject: e.subject, html: e.html, text: e.text, tag: "feedback", replyTo: buyer.email ?? undefined })
      .catch((err) => console.error(`[feedback] staff email: ${err.message}`));
  } else {
    console.warn("[feedback] no FEEDBACK_EMAIL or STAFF_EMAIL: saved without emailing");
  }
  return row;
}

export async function listFeedback(shop: string, status: string | null) {
  const where = { shop, ...(status && status in FEEDBACK_STATUSES ? { status } : {}) };
  const [rows, counts] = await Promise.all([
    prisma.feedback.findMany({ where, orderBy: { createdAt: "desc" }, take: 200 }),
    prisma.feedback.groupBy({ by: ["status"], where: { shop }, _count: { _all: true } }),
  ]);
  return { rows, counts: Object.fromEntries(counts.map((c) => [c.status, c._count._all])) as Record<string, number> };
}

export async function updateFeedback(shop: string, id: string, status: string, staffNote: string | null) {
  if (!(status in FEEDBACK_STATUSES)) throw new FeedbackError("Unknown status");
  const r = await prisma.feedback.updateMany({
    where: { id, shop },
    data: { status: status as FeedbackStatus, staffNote: staffNote?.trim().slice(0, 2000) || null },
  });
  if (!r.count) throw new FeedbackError("That feedback couldn't be found");
}
