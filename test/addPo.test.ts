import { test } from "node:test";
import assert from "node:assert/strict";
import { PoError, cleanPo, mayAddPo, safeToResend } from "../src/orders/addPo.ts";

test("PO numbers: real ones only", () => {
  assert.equal(cleanPo("  4500  123 "), "4500 123");
  assert.throws(() => cleanPo(" "), PoError);
  assert.throws(() => cleanPo("PO REQUIRED - Jane"), PoError);
  assert.throws(() => cleanPo("NO PO REQUIRED - Jane"), PoError);
});

test("who may add the PO: the buyer who ordered, or the admin; only while it's PO REQUIRED", () => {
  const o = { customerId: "gid://shopify/Customer/1", poNumber: "PO REQUIRED - Jane", status: "sent" };
  assert.ok(mayAddPo(o, { customerId: "gid://shopify/Customer/1", isAdmin: false }));
  assert.ok(mayAddPo(o, { customerId: "gid://shopify/Customer/9", isAdmin: true }));
  assert.ok(!mayAddPo(o, { customerId: "gid://shopify/Customer/9", isAdmin: false }), "another site manager");
  assert.ok(!mayAddPo({ ...o, poNumber: "4500" }, { customerId: "gid://shopify/Customer/1", isAdmin: true }), "already has a PO");
  assert.ok(!mayAddPo({ ...o, status: "rejected" }, { customerId: "gid://shopify/Customer/1", isAdmin: true }));
});

test("re-send to Unleashed only when the order is untouched and Parked", () => {
  const lines = [{ Product: { ProductCode: "1-CT-0026" }, OrderQuantity: 1, UnitPrice: 55.85 }, { Product: { ProductCode: "8-BN-0014" }, OrderQuantity: 2, UnitPrice: 42.79 }];
  const sent = { DeliveryName: "Head Office Hilton", SalesOrderLines: lines };
  assert.ok(safeToResend(sent, { OrderStatus: "Parked", DeliveryName: "Head Office Hilton", SalesOrderLines: [...lines].reverse() }));
  assert.ok(!safeToResend(sent, { OrderStatus: "Placed", DeliveryName: "Head Office Hilton", SalesOrderLines: lines }), "no longer Parked");
  assert.ok(!safeToResend(sent, { OrderStatus: "Parked", DeliveryName: "Head Office Hilton", SalesOrderLines: [lines[0]!] }), "a line was removed");
  assert.ok(!safeToResend(sent, { OrderStatus: "Parked", DeliveryName: "Head Office Hilton", SalesOrderLines: [lines[0]!, { ...lines[1]!, OrderQuantity: 3 }] }), "quantity changed");
  assert.ok(!safeToResend(sent, { OrderStatus: "Parked", DeliveryName: "Other site", SalesOrderLines: lines }), "delivery changed");
  assert.ok(!safeToResend(sent, null));
});

import { orderReceivedEmail } from "../src/email/templates.ts";

test("order email: 'Add your PO number' only when sent without a PO; subject never says 'PO PO'", () => {
  const o = { reference: "#D10", unleashedOrderNumber: "SO-1", companyName: "Test Co", siteName: "Hilton", poNumber: "PO REQUIRED - Jane Smith", buyerName: "Jane", goodsExGst: 10, lines: [] };
  const e = orderReceivedEmail(o, { accountUrl: "https://shop.test/account" });
  assert.equal(e.subject, "Order received: PO REQUIRED - Jane Smith for Hilton");
  assert.match(e.html, /Add your PO number/);
  assert.match(e.text, /https:\/\/shop.test\/account/);
  const withPo = orderReceivedEmail({ ...o, poNumber: "4500123" }, { accountUrl: "https://shop.test/account" });
  assert.equal(withPo.subject, "Order received: PO 4500123 for Hilton");
  assert.doesNotMatch(withPo.html, /Add your PO number/);
});
