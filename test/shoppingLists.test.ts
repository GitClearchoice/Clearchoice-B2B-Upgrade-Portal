import { test } from "node:test";
import assert from "node:assert/strict";
import { ListError, MAX_ITEMS_PER_LIST, cleanItems, cleanListName, isRetailListOwner, mergeItems, retailListOwner, sameListName, variantNumber } from "../src/b2b/shoppingLists.ts";

test("list names are trimmed, limited and compared ignoring case and spaces", () => {
  assert.equal(cleanListName("  Weekly   order "), "Weekly order");
  assert.throws(() => cleanListName("   "), ListError);
  assert.equal(cleanListName("x".repeat(200)).length, 80);
  assert.ok(sameListName("Weekly order", " weekly  ORDER"));
  assert.ok(!sameListName("Weekly", "Monthly"));
});

test("variant ids accept numbers and GIDs only", () => {
  assert.equal(variantNumber("gid://shopify/ProductVariant/4455"), "4455");
  assert.equal(variantNumber(4455), "4455");
  assert.throws(() => variantNumber("gid://shopify/Product/1"), ListError);
  assert.throws(() => variantNumber("abc"), ListError);
});

test("items are validated", () => {
  assert.deepEqual(cleanItems([{ variantId: "1", sku: " AB-1 ", title: " Gloves  L ", quantity: 3 }]), [{ variantId: "1", sku: "AB-1", title: "Gloves L", quantity: 3 }]);
  assert.deepEqual(cleanItems([{ variantId: "2" }]), [{ variantId: "2", sku: null, title: "Product", quantity: 1 }]);
  assert.throws(() => cleanItems([{ variantId: "1", quantity: 0 }]), ListError);
  assert.throws(() => cleanItems([{ variantId: "1", quantity: 1.5 }]), ListError);
  assert.deepEqual(cleanItems("nope"), []);
  assert.throws(() => cleanItems(Array.from({ length: MAX_ITEMS_PER_LIST + 1 }, (_, i) => ({ variantId: String(i + 1) }))), ListError);
});

test("merging adds quantities for products already on the list, keeps order", () => {
  const cur = [{ variantId: "1", sku: "A", title: "A", quantity: 2 }, { variantId: "2", sku: "B", title: "B", quantity: 1 }];
  const out = mergeItems(cur, [{ variantId: "2", sku: "B", title: "B", quantity: 4 }, { variantId: "3", sku: "C", title: "C", quantity: 1 }]);
  assert.deepEqual(out.map((i) => [i.variantId, i.quantity]), [["1", 2], ["2", 5], ["3", 1]]);
  assert.equal(cur[1]!.quantity, 1, "doesn't change the input");
  const rep = mergeItems([], [{ variantId: "1", title: "A", quantity: 2 }, { variantId: "1", title: "A", quantity: 7 }], "replace");
  assert.deepEqual(rep.map((i) => [i.variantId, i.quantity]), [["1", 7]]);
});

test("retail customers' lists are owned by the customer, never a trade company or site", () => {
  assert.equal(retailListOwner("gid://shopify/Customer/123"), "retail:123");
  assert.equal(retailListOwner("123"), "retail:123");
  assert.ok(isRetailListOwner("retail:123"));
  assert.ok(!isRetailListOwner("gid://shopify/Company/5"));
  assert.ok(!isRetailListOwner("gid://shopify/CompanyLocation/5"));
  assert.throws(() => retailListOwner(""), ListError);
});
