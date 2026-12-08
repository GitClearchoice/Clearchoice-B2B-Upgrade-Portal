import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import { graphqlFor } from "../orders.server";
import { ListError, listAction, listsForSite, type ListActionBody } from "../shopping-lists.server";
import { BUYER_QUERY, BuyerError, buyerContext, type BuyerQueryData } from "../../src/b2b/buyer.ts";
import { retailListOwner } from "../../src/b2b/shoppingLists.ts";

// Shopping lists on the storefront (product page, product cards, cart).
// Trade buyers: lists belong to the delivery site and are shared by everyone who orders for it.
// Retail customers (not a company contact): their own private lists, owned by the customer.
// GET  https://<shop>/apps/b2b/lists?location=<site id>   → { site, lists, personal }
// POST (JSON) { location, action: create|rename|delete|add|set, listId?, name?, items? }

async function buyerFor(request: Request, location: string | null) {
  const { admin, session } = await authenticate.public.appProxy(request);
  const customerId = new URL(request.url).searchParams.get("logged_in_customer_id");
  if (!customerId) return { error: json({ error: "Please log in" }, 401) };
  if (!admin || !session) return { error: json({ error: "App not installed" }, 503) };
  const data = await graphqlFor(admin)<BuyerQueryData>(BUYER_QUERY, { id: `gid://shopify/Customer/${customerId}` });
  const buyer = buyerContext(data, location);
  const shop = session.shop;
  if (!buyer) {
    // Retail customer: one personal "site" (their account). A trade contact whose sites aren't ready gets
    // a BuyerError from buyerContext above instead, never retail lists.
    if (!data.customer) return { error: json({ error: "Please log in" }, 401) };
    const owner = retailListOwner(data.customer.id);
    const who = data.customer.displayName || "You";
    return {
      shop,
      personal: true,
      scope: { shop, companyId: owner, siteIds: [owner] },
      site: { id: owner, name: "your account" },
      by: `${who}${data.customer.email?.emailAddress ? ` <${data.customer.email.emailAddress}>` : ""}`,
    };
  }
  return {
    shop,
    personal: false,
    scope: { shop, companyId: buyer.companyId, siteIds: buyer.sites.map((s) => s.id) },
    site: { id: buyer.site.id, name: buyer.site.name },
    by: `${buyer.name}${buyer.email ? ` <${buyer.email}>` : ""}`,
  };
}

export const loader = async ({ request }: LoaderFunctionArgs) => {
  try {
    const r = await buyerFor(request, new URL(request.url).searchParams.get("location"));
    if ("error" in r) return r.error;
    const lists = await listsForSite(r.scope, r.site.id);
    return json({ site: r.site, personal: r.personal, lists });
  } catch (e) {
    return failed(e);
  }
};

export const action = async ({ request }: ActionFunctionArgs) => {
  if (request.method !== "POST") return json({ error: "POST only" }, 405);
  if (!request.headers.get("content-type")?.includes("application/json")) return json({ error: "Expected JSON" }, 415);
  try {
    let body: ListActionBody & { location?: string };
    try { body = await request.json(); } catch { return json({ error: "Bad request" }, 400); }
    const r = await buyerFor(request, body.location ? String(body.location) : null);
    if ("error" in r) return r.error;
    if (body.action === "create") body.siteId = r.site.id; // the storefront always works on the current site
    if (body.action === "copy" && r.personal) return json({ error: "Copying lists is for trade sites" }, 400);
    return json(await listAction(r.scope, body, r.by));
  } catch (e) {
    return failed(e);
  }
};

function failed(e: unknown) {
  if (e instanceof ListError || e instanceof BuyerError) return json({ error: e.message }, 400);
  if (e instanceof Response) throw e;
  console.error(`[lists] ${(e as Error).stack}`);
  return json({ error: "Sorry, shopping lists aren't available right now. Please try again." }, 500);
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store" } });
}
