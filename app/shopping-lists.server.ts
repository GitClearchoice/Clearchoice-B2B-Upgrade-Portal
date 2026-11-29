// Shopping lists, stored per delivery site (see src/b2b/shoppingLists.ts for the rules).
// Every call names the sites the person may use: a storefront buyer's own sites, or for the
// head-office admin every open site of the company.
import prisma from "./db.server";
import {
  ListError,
  MAX_LISTS_PER_SITE,
  cleanItems,
  cleanListName,
  mergeItems,
  sameListName,
  type ListItemInput,
} from "../src/b2b/shoppingLists.ts";

export interface ListScope {
  shop: string;
  companyId: string;
  /** CompanyLocation GIDs this person may use. */
  siteIds: string[];
}

const withItems = { items: { orderBy: { position: "asc" as const } } };

type Row = Awaited<ReturnType<typeof findList>>;

function view(l: NonNullable<Row>) {
  return {
    id: l.id,
    name: l.name,
    siteId: l.locationId,
    updatedAt: l.updatedAt.toISOString(),
    updatedBy: l.updatedBy,
    items: l.items.map((i) => ({ id: i.id, variantId: i.variantId, sku: i.sku, title: i.title, quantity: i.quantity })),
  };
}
export type ShoppingListView = ReturnType<typeof view>;

function checkSite(scope: ListScope, siteId: string) {
  if (!scope.siteIds.includes(siteId)) throw new ListError("That site isn't one you can use (it may have been closed)");
}

function findList(scope: ListScope, id: string) {
  return prisma.shoppingList.findFirst({ where: { id: String(id), shop: scope.shop, companyId: scope.companyId }, include: withItems });
}

async function ownList(scope: ListScope, id: string) {
  const l = await findList(scope, id);
  if (!l || !scope.siteIds.includes(l.locationId)) throw new ListError("That list couldn't be found (it may have been deleted)");
  return l;
}

export async function listsForSite(scope: ListScope, siteId: string): Promise<ShoppingListView[]> {
  checkSite(scope, siteId);
  const rows = await prisma.shoppingList.findMany({
    where: { shop: scope.shop, companyId: scope.companyId, locationId: siteId },
    include: withItems,
    orderBy: { name: "asc" },
  });
  return rows.map(view);
}

/** Number of lists per site (for the site picker on the account page). */
export async function listCounts(scope: ListScope): Promise<Record<string, number>> {
  const rows = await prisma.shoppingList.groupBy({
    by: ["locationId"],
    where: { shop: scope.shop, companyId: scope.companyId, locationId: { in: scope.siteIds } },
    _count: { _all: true },
  });
  return Object.fromEntries(rows.map((r) => [r.locationId, r._count._all]));
}

async function writeItems(listId: string, items: ListItemInput[]) {
  await prisma.$transaction([
    prisma.shoppingListItem.deleteMany({ where: { listId } }),
    prisma.shoppingListItem.createMany({
      data: items.map((i, position) => ({ listId, variantId: i.variantId, sku: i.sku ?? null, title: i.title, quantity: i.quantity, position })),
    }),
  ]);
}

const current = (l: NonNullable<Row>): ListItemInput[] =>
  l.items.map((i) => ({ variantId: i.variantId, sku: i.sku, title: i.title, quantity: i.quantity }));

export async function createList(scope: ListScope, siteId: string, rawName: unknown, by: string, rawItems?: unknown) {
  checkSite(scope, siteId);
  const name = cleanListName(rawName);
  const items = mergeItems([], cleanItems(rawItems));
  const existing = await prisma.shoppingList.findMany({ where: { shop: scope.shop, companyId: scope.companyId, locationId: siteId }, select: { name: true } });
  if (existing.some((e) => sameListName(e.name, name))) throw new ListError(`This site already has a list called "${name}"`);
  if (existing.length >= MAX_LISTS_PER_SITE) throw new ListError(`A site can have at most ${MAX_LISTS_PER_SITE} lists`);
  const l = await prisma.shoppingList.create({ data: { shop: scope.shop, companyId: scope.companyId, locationId: siteId, name, createdBy: by, updatedBy: by } });
  if (items.length) await writeItems(l.id, items);
  return view((await findList(scope, l.id))!);
}

export async function renameList(scope: ListScope, id: string, rawName: unknown, by: string) {
  const l = await ownList(scope, id);
  const name = cleanListName(rawName);
  const others = await prisma.shoppingList.findMany({ where: { shop: scope.shop, companyId: scope.companyId, locationId: l.locationId, NOT: { id: l.id } }, select: { name: true } });
  if (others.some((e) => sameListName(e.name, name))) throw new ListError(`This site already has a list called "${name}"`);
  await prisma.shoppingList.update({ where: { id: l.id }, data: { name, updatedBy: by } });
}

export async function deleteList(scope: ListScope, id: string) {
  const l = await ownList(scope, id);
  await prisma.shoppingList.delete({ where: { id: l.id } });
}

/** Adds products to a list (quantities add up for products already on it). */
export async function addToList(scope: ListScope, id: string, rawItems: unknown, by: string) {
  const l = await ownList(scope, id);
  const items = mergeItems(current(l), cleanItems(rawItems));
  await writeItems(l.id, items);
  await prisma.shoppingList.update({ where: { id: l.id }, data: { updatedBy: by } });
  return view((await findList(scope, l.id))!);
}

/** Replaces the list's items (edited quantities, removed products, new order). */
export async function setListItems(scope: ListScope, id: string, rawItems: unknown, by: string) {
  const l = await ownList(scope, id);
  const items = mergeItems([], cleanItems(rawItems), "replace");
  await writeItems(l.id, items);
  await prisma.shoppingList.update({ where: { id: l.id }, data: { updatedBy: by } });
  return view((await findList(scope, l.id))!);
}

/**
 * Copies a list to other sites. A site that already has a list with the same name gets that list's
 * products replaced by this one's. Returns how many sites got a new list and how many were updated.
 */
export async function copyList(scope: ListScope, id: string, toSiteIds: unknown, by: string) {
  const l = await ownList(scope, id);
  const targets = [...new Set((Array.isArray(toSiteIds) ? toSiteIds : []).map(String))].filter((s) => s !== l.locationId);
  if (!targets.length) throw new ListError("Choose at least one other site");
  targets.forEach((s) => checkSite(scope, s));
  const items = current(l);
  let created = 0;
  let updated = 0;
  for (const siteId of targets) {
    const there = await prisma.shoppingList.findMany({ where: { shop: scope.shop, companyId: scope.companyId, locationId: siteId }, select: { id: true, name: true } });
    const same = there.find((e) => sameListName(e.name, l.name));
    if (same) {
      await writeItems(same.id, items);
      await prisma.shoppingList.update({ where: { id: same.id }, data: { updatedBy: by } });
      updated++;
    } else {
      if (there.length >= MAX_LISTS_PER_SITE) continue;
      const n = await prisma.shoppingList.create({ data: { shop: scope.shop, companyId: scope.companyId, locationId: siteId, name: l.name, createdBy: by, updatedBy: by } });
      await writeItems(n.id, items);
      created++;
    }
  }
  return { created, updated };
}

export { ListError };

export interface ListActionBody {
  action?: string;
  siteId?: string;
  listId?: string;
  name?: string;
  items?: unknown;
  sites?: unknown;
}

/** One handler for the storefront and the account page. Returns the JSON reply. */
export async function listAction(scope: ListScope, body: ListActionBody, by: string): Promise<Record<string, unknown>> {
  const id = String(body.listId ?? "");
  switch (body.action) {
    case "create": {
      const list = await createList(scope, String(body.siteId ?? ""), body.name, by, body.items);
      return { ok: true, list, message: `List "${list.name}" saved` };
    }
    case "rename":
      await renameList(scope, id, body.name, by);
      return { ok: true, message: "List renamed" };
    case "delete":
      await deleteList(scope, id);
      return { ok: true, message: "List deleted" };
    case "add": {
      const list = await addToList(scope, id, body.items, by);
      return { ok: true, list, message: `Added to "${list.name}"` };
    }
    case "set": {
      const list = await setListItems(scope, id, body.items, by);
      return { ok: true, list, message: `"${list.name}" saved` };
    }
    case "copy": {
      const r = await copyList(scope, id, body.sites, by);
      const parts = [r.created && `added to ${r.created} site${r.created === 1 ? "" : "s"}`, r.updated && `updated at ${r.updated} site${r.updated === 1 ? "" : "s"}`].filter(Boolean);
      return { ok: true, ...r, message: `List ${parts.join(" and ") || "not copied (those sites have too many lists)"}` };
    }
    default:
      throw new ListError("Unknown action");
  }
}

const PRODUCT_SEARCH = `#graphql
  query ListProductSearch($q: String!) {
    products(first: 15, query: $q, sortKey: RELEVANCE) {
      nodes {
        title
        variants(first: 20) { nodes { id sku title } }
      }
    }
  }`;

interface ProductSearchData {
  products: { nodes: { title: string; variants: { nodes: { id: string; sku: string | null; title: string }[] } }[] };
}

/** Active products matching a name or SKU, as list items (one per variant). For the account page. */
export async function searchProducts(shopify: (q: string, v?: Record<string, unknown>) => Promise<unknown>, raw: string) {
  const words = raw.replace(/["\\():]/g, " ").trim().split(/\s+/).filter(Boolean).slice(0, 6);
  if (!words.length) return [];
  const text = words.map((w) => `${w}*`).join(" ");
  const q = `status:active AND ((${text}) OR sku:${words.join("")}*)`;
  const data = (await shopify(PRODUCT_SEARCH, { q })) as ProductSearchData;
  return data.products.nodes.flatMap((p) =>
    p.variants.nodes.map((v) => ({
      variantId: v.id.replace(/\D+/g, ""),
      sku: v.sku,
      title: v.title && v.title !== "Default Title" ? `${p.title} – ${v.title}` : p.title,
    })),
  ).slice(0, 40);
}
