import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import { graphqlFor } from "../orders.server";
import { ListError, listAction, listsForSite, type ListActionBody } from "../shopping-lists.server";
import { BUYER_QUERY, BuyerError, buyerContext, type BuyerContext, type BuyerQueryData } from "../../src/b2b/buyer.ts";

// Shopping lists on the storefront (product page, product cards, cart). Lists belong to the delivery site
// and are shared by everyone who orders for it.
// GET  https://<shop>/apps/b2b/lists?location=<site id>   → { site, lists }
// POST (JSON) { location, action: create|rename|delete|add|set, listId?, name?, items? }

async function buyerFor(request: Request, location: string | null) {
  const { admin, session } = await authenticate.public.appProxy(request);
  const customerId = new URL(request.url).searchParams.get("logged_in_customer_id");
  if (!customerId) return { error: json({ error: "Please log in" }, 401) };
  if (!admin || !session) return { error: json({ error: "App not installed" }, 503) };
  const data = await graphqlFor(admin)<BuyerQueryData>(BUYER_QUERY, { id: `gid://shopify/Customer/${customerId}` });
  const buyer = buyerContext(data, location);
  if (!buyer) return { error: json({ error: "Shopping lists are for trade accounts" }, 403) };
  return { buyer, shop: session.shop };
}

const scopeOf = (shop: string, b: BuyerContext) => ({ shop, companyId: b.companyId, siteIds: b.sites.map((s) => s.id) });

export const loader = async ({ request }: LoaderFunctionArgs) => {
  try {
    const r = await buyerFor(request, new URL(request.url).searchParams.get("location"));
    if ("error" in r) return r.error;
    const lists = await listsForSite(scopeOf(r.shop, r.buyer), r.buyer.site.id);
    return json({ site: { id: r.buyer.site.id, name: r.buyer.site.name }, lists });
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
    const by = `${r.buyer.name}${r.buyer.email ? ` <${r.buyer.email}>` : ""}`;
    if (body.action === "create") body.siteId = r.buyer.site.id; // the storefront always works on the current site
    return json(await listAction(scopeOf(r.shop, r.buyer), body, by));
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
