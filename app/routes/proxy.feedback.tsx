import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import { graphqlFor } from "../orders.server";
import { FeedbackError, createFeedback } from "../feedback.server";
import { BUYER_QUERY, BuyerError, buyerContext, type BuyerQueryData } from "../../src/b2b/buyer.ts";

// POST https://<shop>/apps/b2b/feedback  (JSON) { kind, message, pageUrl, location }
// The store's Feedback button (trade buyers). Saved and emailed to Clearchoice staff.
export const action = async ({ request }: ActionFunctionArgs) => {
  if (request.method !== "POST") return json({ error: "POST only" }, 405);
  const { admin, session } = await authenticate.public.appProxy(request);
  const customerId = new URL(request.url).searchParams.get("logged_in_customer_id");
  if (!customerId) return json({ error: "Please log in" }, 401);
  if (!admin || !session) return json({ error: "App not installed" }, 503);
  if (!request.headers.get("content-type")?.includes("application/json")) return json({ error: "Expected JSON" }, 415);
  let body: { location?: string } & Record<string, unknown>;
  try { body = await request.json(); } catch { return json({ error: "Bad request" }, 400); }
  try {
    const data = await graphqlFor(admin)<BuyerQueryData>(BUYER_QUERY, { id: `gid://shopify/Customer/${customerId}` });
    let buyer;
    try {
      buyer = buyerContext(data, body.location ? String(body.location) : null);
    } catch (e) {
      if (!(e instanceof BuyerError)) throw e;
      buyer = buyerContext(data); // site closed since the page loaded: file it under their first site
    }
    if (!buyer) return json({ error: "Feedback here is for trade accounts. Please contact us instead." }, 403);
    await createFeedback(session.shop, buyer, body, "store");
    return json({ ok: true, message: "Thanks for your feedback. Our team will look at it and get back to you if needed." });
  } catch (e) {
    if (e instanceof FeedbackError || e instanceof BuyerError) return json({ error: e.message }, 400);
    console.error(`[feedback] ${(e as Error).stack}`);
    return json({ error: "Sorry, your feedback couldn't be sent. Please try again or email us." }, 500);
  }
};

export const loader = () => json({ error: "POST only" }, 405);

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store" } });
}
