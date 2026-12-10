// Shared by the customer account extensions' backend routes (/customer/...): checks the customer
// account session token, loads the buyer, and says whether they're the company's head-office admin.
import { authenticate, unauthenticated } from "./shopify.server";
import { graphqlFor, orderDeps } from "./orders.server";
import { BUYER_QUERY, BuyerError, buyerContext, type BuyerContext, type BuyerQueryData } from "../src/b2b/buyer.ts";
import { headOfficeScope, type ShopifyGraphql } from "../src/orders/placeOrder.ts";

export interface CustomerContext {
  cors: (r: Response) => Response;
  shop: string;
  shopify: ShopifyGraphql;
  buyer: BuyerContext | null;
  /** A head-office admin (of every site, or of adminSites). */
  isAdmin: boolean;
  /** The sites this head-office admin looks after; null = every site (or not an admin). */
  adminSites: string[] | null;
  /** A company contact who can't use the portal yet (no open sites linked to Unleashed): why, for the customer. */
  problem: string | null;
  /**
   * A company contact with no usable sites yet (e.g. a new company): enough to let its head-office admin
   * request the first site. null otherwise.
   */
  pending: { companyId: string; companyName: string; name: string; email: string | null; customerCode: string | null; isAdmin: boolean } | null;
}

export async function customerContext(request: Request): Promise<CustomerContext> {
  const { sessionToken, cors } = await authenticate.public.customerAccount(request);
  const dest = String(sessionToken.dest ?? "");
  const shop = dest.startsWith("http") ? new URL(dest).hostname : dest;
  const sub = String(sessionToken.sub ?? "");
  const { admin } = await unauthenticated.admin(shop);
  const shopify = graphqlFor(admin);
  // The checkout & accounts editor previews with a sample customer that isn't a real customer: treat anyone
  // who can't be looked up as "not a trade customer" (the extensions then show nothing) instead of an error.
  const id = /^gid:\/\/shopify\/Customer\/\d+$/.test(sub) ? sub : /^\d+$/.test(sub) ? `gid://shopify/Customer/${sub}` : null;
  let data: BuyerQueryData = { customer: null };
  if (id) {
    try {
      data = await shopify<BuyerQueryData>(BUYER_QUERY, { id });
    } catch (e) {
      console.warn(`[customer] couldn't look up ${id}: ${(e as Error).message}`);
    }
  }
  let buyer: BuyerContext | null = null;
  let problem: string | null = null;
  let pending: CustomerContext["pending"] = null;
  try {
    buyer = buyerContext(data);
  } catch (e) {
    if (!(e instanceof BuyerError)) throw e;
    const profile = data.customer?.companyContactProfiles[0];
    const company = profile?.company.name;
    problem = `Your login is linked to ${company ?? "a trade account"}, but no delivery sites are set up for you yet.`;
    console.warn(`[customer] ${id}: ${e.message}`);
    if (profile && data.customer) {
      const email = data.customer.email?.emailAddress ?? null;
      const scope = email ? await headOfficeScope(orderDeps(shopify), profile.company.id, email, []).catch(() => null) : null;
      pending = {
        companyId: profile.company.id,
        companyName: profile.company.name,
        name: data.customer.displayName,
        email,
        customerCode: profile.company.code?.value?.trim() || null,
        isAdmin: !!scope && !scope.sites,
      };
    }
  }
  let isAdmin = false;
  let adminSites: string[] | null = null;
  if (buyer) {
    const scope = await headOfficeScope(orderDeps(shopify), buyer.companyId, buyer.email, buyer.adminSiteIds);
    isAdmin = !!scope;
    adminSites = scope?.sites ?? null;
  }
  return { cors: cors as (r: Response) => Response, shop, shopify, buyer, isAdmin, adminSites, problem, pending };
}

export function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store" } });
}

/** Adds the cross-site headers the customer account extensions need (also to error replies). */
export function withCors(request: Request, res: Response): Response {
  const headers = new Headers(res.headers);
  if (request.headers.get("Origin")) {
    headers.set("Access-Control-Allow-Origin", "*");
    headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
    headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  }
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

/**
 * Runs a customer-account backend handler so that every reply, including a rejected session token or
 * a server error, reaches the extension readably (with CORS headers) and errors are logged.
 */
export async function handleCustomer(request: Request, what: string, fn: () => Promise<Response>): Promise<Response> {
  if (request.method === "OPTIONS") return withCors(request, new Response(null, { status: 204 }));
  try {
    return withCors(request, await fn());
  } catch (e) {
    if (e instanceof Response) {
      console.error(`[${what}] ${request.method} rejected: ${e.status} ${e.statusText}`);
      const msg = e.status === 401 ? "Your session has expired. Please reload the page." : `Request failed (${e.status}).`;
      return withCors(request, json({ error: msg }, e.status));
    }
    console.error(`[${what}] ${request.method} failed: ${(e as Error).stack}`);
    return withCors(request, json({ error: `Sorry, something went wrong: ${(e as Error).message}` }, 500));
  }
}
