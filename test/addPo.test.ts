import { test } from "node:test";
import assert from "node:assert/strict";
import { PoError, cleanPo, mayAddPo } from "../src/orders/addPo.ts";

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

import { approvalToken, readApprovalToken, verifyApprovalToken } from "../src/orders/approvalToken.ts";

test("approval links: old style still valid; per-admin links say whose they are and can't be altered", () => {
  const now = Date.parse("2026-12-01T00:00:00Z");
  const old = approvalToken("o1", "s3cret", 30, now);
  assert.equal(verifyApprovalToken("o1", old, "s3cret", now), "ok");
  assert.deepEqual(readApprovalToken("o1", old, "s3cret", now), { status: "ok", who: null });
  const mine = approvalToken("o1", "s3cret", 30, now, "Jo@Example.com");
  assert.deepEqual(readApprovalToken("o1", mine, "s3cret", now), { status: "ok", who: "jo@example.com" });
  const [exp, , sig] = mine.split(".");
  const forged = `${exp}.${Buffer.from("boss@example.com").toString("base64url")}.${sig}`;
  assert.equal(readApprovalToken("o1", forged, "s3cret", now).status, "invalid", "can't swap in someone else");
  assert.equal(readApprovalToken("o2", mine, "s3cret", now).status, "invalid", "other order");
  assert.equal(readApprovalToken("o1", mine, "s3cret", now + 31 * 86_400_000).status, "expired");
});
