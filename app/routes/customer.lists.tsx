import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { customerContext, handleCustomer, json, type CustomerContext } from "../customer-auth.server";
import { openSites } from "../customer-budgets.server";
import { siteCodes } from "../site-codes.server";
import { ListError, listAction, listCounts, listsForSite, searchProducts, type ListActionBody, type ListScope } from "../shopping-lists.server";

// Backend for the "Shopping lists" view of the customer account page (extension site-budgets).
// Every trade buyer can use the lists of their own sites; the head-office admin can use every open site's
// lists and copy a list to other sites.
// GET ?site=<location id>            → { sites, site, lists, isAdmin }
// GET ?search=<text>                 → { products } (to add to a list)
// POST { action: create|rename|delete|add|set|copy, siteId?, listId?, name?, items?, sites? }

export const loader = ({ request }: LoaderFunctionArgs) => handleCustomer(request, "lists", () => listsLoader(request));
export const action = ({ request }: ActionFunctionArgs) => handleCustomer(request, "lists", () => listsAction(request));

async function sitesFor(c: CustomerContext) {
  const b = c.buyer!;
  if (!c.isAdmin) return b.sites.map((s) => ({ id: s.id, name: s.name, code: null as string | null }));
  const [sites, codes] = await Promise.all([openSites(c.shop, c.shopify, b.companyId, c.adminSites), siteCodes(c.shop, b.companyId)]);
  return sites.map((s) => ({ id: s.locationId, name: s.name, code: codes.get(s.locationId) ?? null }));
}

const scopeOf = (c: CustomerContext, sites: { id: string }[]): ListScope => ({ shop: c.shop, companyId: c.buyer!.companyId, siteIds: sites.map((s) => s.id) });

async function listsLoader(request: Request) {
  const c = await customerContext(request);
  if (!c.buyer) return c.cors(json({ trade: false, problem: c.problem }));
  const url = new URL(request.url);
  const search = url.searchParams.get("search");
  if (search != null) return c.cors(json({ products: await searchProducts(c.shopify, search.slice(0, 100)) }));
  const sites = await sitesFor(c);
  const scope = scopeOf(c, sites);
  const want = url.searchParams.get("site");
  const site = sites.find((s) => s.id === want) ?? sites.find((s) => s.id === c.buyer!.site.id) ?? sites[0];
  if (!site) return c.cors(json({ trade: true, isAdmin: c.isAdmin, company: c.buyer.companyName, sites: [], lists: [] }));
  const [lists, counts] = await Promise.all([listsForSite(scope, site.id), listCounts(scope)]);
  return c.cors(json({
    trade: true,
    isAdmin: c.isAdmin,
    company: c.buyer.companyName,
    storeUrl: `https://${c.shop}`, // the myshopify domain redirects to the store's own domain
    sites: sites.map((s) => ({ ...s, lists: counts[s.id] ?? 0 })),
    site: site.id,
    lists,
  }));
}

async function listsAction(request: Request) {
  const c = await customerContext(request);
  if (!c.buyer) return c.cors(json({ error: "Shopping lists are for trade accounts." }, 403));
  let body: ListActionBody;
  try { body = await request.json(); } catch { return c.cors(json({ error: "Bad request" }, 400)); }
  if (body.action === "copy" && !c.isAdmin) return c.cors(json({ error: "Only your head-office admin can copy lists to other sites." }, 403));
  const sites = await sitesFor(c);
  const by = `${c.buyer.name}${c.buyer.email ? ` <${c.buyer.email}>` : ""} (customer account)`;
  try {
    return c.cors(json(await listAction(scopeOf(c, sites), body, by)));
  } catch (e) {
    if (e instanceof ListError) return c.cors(json({ error: e.message }, 400));
    throw e;
  }
}
