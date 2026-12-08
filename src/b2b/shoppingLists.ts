// Shopping lists: rules shared by the storefront (app proxy) and the customer account page.
// A list belongs to one delivery site; items are product variants with a usual quantity.

export const MAX_LISTS_PER_SITE = 100;
export const MAX_ITEMS_PER_LIST = 250;
export const MAX_QTY = 100_000;

export class ListError extends Error {}

export interface ListItemInput {
  variantId: string;
  sku?: string | null;
  title: string;
  quantity: number;
}

/** Trims and limits a list name; empty names are refused. */
export function cleanListName(raw: unknown): string {
  const name = String(raw ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  if (!name) throw new ListError("Enter a name for the list");
  return name;
}

/** Same name ignoring case and spacing ("Weekly order" = "weekly  ORDER"). */
export const sameListName = (a: string, b: string) => a.replace(/\s+/g, " ").trim().toLowerCase() === b.replace(/\s+/g, " ").trim().toLowerCase();

/** "gid://shopify/ProductVariant/123" or "123" → "123"; anything else is refused. */
export function variantNumber(raw: unknown): string {
  const s = String(raw ?? "").trim();
  const m = /^(?:gid:\/\/shopify\/ProductVariant\/)?(\d{1,20})$/.exec(s);
  if (!m) throw new ListError(`"${s.slice(0, 40)}" isn't a product variant`);
  return m[1]!;
}

/** Validates items from a request. Quantities must be whole numbers from 1 to MAX_QTY. */
export function cleanItems(raw: unknown): ListItemInput[] {
  if (!Array.isArray(raw)) return [];
  if (raw.length > MAX_ITEMS_PER_LIST) throw new ListError(`A list can hold at most ${MAX_ITEMS_PER_LIST} products`);
  return raw.map((r) => {
    const o = (r ?? {}) as Record<string, unknown>;
    const quantity = Number(o.quantity ?? 1);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QTY) throw new ListError("Quantities must be whole numbers of 1 or more");
    const title = String(o.title ?? "").replace(/\s+/g, " ").trim().slice(0, 200) || "Product";
    const sku = String(o.sku ?? "").trim().slice(0, 100) || null;
    return { variantId: variantNumber(o.variantId), sku, title, quantity };
  });
}

/**
 * Adds items to a list's current items: a product already on the list gets the quantities added
 * (or replaced, with mode "replace"); new products go on the end. Order is kept.
 */
export function mergeItems(current: ListItemInput[], add: ListItemInput[], mode: "add" | "replace" = "add"): ListItemInput[] {
  const out = current.map((i) => ({ ...i }));
  for (const a of add) {
    const hit = out.find((i) => i.variantId === a.variantId);
    if (hit) {
      hit.quantity = Math.min(MAX_QTY, mode === "add" ? hit.quantity + a.quantity : a.quantity);
      hit.title = a.title || hit.title;
      hit.sku = a.sku ?? hit.sku;
    } else {
      out.push({ ...a });
    }
  }
  if (out.length > MAX_ITEMS_PER_LIST) throw new ListError(`A list can hold at most ${MAX_ITEMS_PER_LIST} products`);
  return out;
}

/**
 * Retail (non-trade) customers' own lists: stored in the same tables as trade lists, with the customer as
 * both "company" and "site", so they can never mix with a trade company's site-shared lists.
 */
export function retailListOwner(customerId: string): string {
  const n = /(\d+)$/.exec(String(customerId))?.[1];
  if (!n) throw new ListError("Please log in");
  return `retail:${n}`;
}
export const isRetailListOwner = (id: string) => id.startsWith("retail:");
