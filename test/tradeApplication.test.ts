import { test } from "node:test";
import assert from "node:assert/strict";
import { TradeApplicationError, applicationLimitHit, cleanTradeApplication, validAbn } from "../src/b2b/tradeApplication.ts";
import { tradeApplicationEmail, tradeApplicationReceivedEmail } from "../src/email/templates.ts";

const good = { businessName: " Acme  Cleaning ", abn: "51 824 753 556", contactName: "Jo Smith", phone: "0400 000 000", address: "1 Test St, Sydney NSW 2000", monthlySpend: "$500 – $2,000", message: "Hi" };

test("ABN check digits", () => {
  assert.equal(validAbn("51824753556"), true);
  assert.equal(validAbn("51824753557"), false);
  assert.equal(validAbn("5182475355"), false);
});

test("a trade application is tidied and checked", () => {
  const a = cleanTradeApplication(good);
  assert.equal(a.businessName, "Acme Cleaning");
  assert.equal(a.abn, "51 824 753 556");
  assert.equal(a.monthlySpend, "$500 – $2,000");
  assert.equal(cleanTradeApplication({ ...good, monthlySpend: "lots" }).monthlySpend, "");
  assert.throws(() => cleanTradeApplication({ ...good, abn: "12 345 678 901" }), TradeApplicationError);
  assert.throws(() => cleanTradeApplication({ ...good, businessName: "" }), TradeApplicationError);
  assert.throws(() => cleanTradeApplication({ ...good, phone: "12" }), TradeApplicationError);
  assert.throws(() => cleanTradeApplication(null), TradeApplicationError);
});

test("application flood guard", () => {
  const now = 1_000_000_000;
  assert.equal(applicationLimitHit({ lastByCustomer: null, todayForStore: 0 }, now), null);
  assert.match(applicationLimitHit({ lastByCustomer: now - 60_000, todayForStore: 0 }, now)!, /already received/);
  assert.equal(applicationLimitHit({ lastByCustomer: now - 11 * 60_000, todayForStore: 0 }, now), null);
  assert.match(applicationLimitHit({ lastByCustomer: null, todayForStore: 50 }, now)!, /call us/);
});

test("application emails escape what the customer typed", () => {
  const a = cleanTradeApplication({ ...good, businessName: "<b>Evil</b> Co" });
  const e = tradeApplicationEmail({ ...a, customerName: "Jo Smith", customerEmail: "jo@example.com", customerAdminUrl: "https://admin.shopify.com/store/x/customers/1" });
  assert.match(e.subject, /Trade account application/);
  assert.ok(!e.html.includes("<b>Evil</b>"));
  assert.match(e.html, /border-radius:999px/);
  assert.match(e.text, /ABN: 51 824 753 556/);
  assert.match(tradeApplicationReceivedEmail({ name: "Jo", businessName: "Acme" }).text, /Hi Jo/);
});
