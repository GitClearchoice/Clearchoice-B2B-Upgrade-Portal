import { test } from "node:test";
import assert from "node:assert/strict";
import { TradeApplicationError, applicationLimitHit, cleanLicence, cleanTradeApplication, validAbn } from "../src/b2b/tradeApplication.ts";
import { tradeApplicationEmail, tradeApplicationReceivedEmail } from "../src/email/templates.ts";

const good = { businessName: " Acme  Cleaning ", abn: "51 824 753 556", contactName: "Jo Smith", phone: "0400 000 000", statementEmail: "accounts@acme.example", address: "1 Test St, Sydney NSW 2000", monthlySpend: "$500 – $2,000", creditLimit: "$5,000", message: "Hi",
  references: [1, 2, 3].map((n) => ({ company: `Ref Co ${n}`, contact: `Person ${n}`, phone: "02 9000 000" + n, email: `ref${n}@example.com` })) };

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
  assert.equal(a.creditLimit, 5000);
  assert.equal(a.statementEmail, "accounts@acme.example");
  assert.throws(() => cleanTradeApplication({ ...good, statementEmail: "acme" }), /statement/);
  assert.equal(a.references.length, 3);
  assert.throws(() => cleanTradeApplication({ ...good, creditLimit: "" }), /credit limit/);
  assert.throws(() => cleanTradeApplication({ ...good, references: good.references.slice(0, 2) }), /trade reference 3/);
  assert.throws(() => cleanTradeApplication({ ...good, references: [{ ...good.references[0], email: "nope" }, ...good.references.slice(1)] }), /valid email for trade reference 1/);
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
  assert.match(e.text, /Credit limit requested: \$5,000/);
  assert.match(e.text, /3\. Ref Co 3: Person 3, 02 9000 0003, ref3@example.com/);
  assert.match(tradeApplicationReceivedEmail({ name: "Jo", businessName: "Acme" }).text, /Hi Jo/);
});

test("driver licence upload: photo or PDF only, checked by content", () => {
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(2000)]);
  const f = cleanLicence({ data: "data:image/jpeg;base64," + jpeg.toString("base64") });
  assert.equal(f.contentType, "image/jpeg");
  assert.equal(f.name, "drivers-licence.jpg");
  assert.equal(f.content.length, jpeg.length);
  const heic = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypheic"), Buffer.alloc(2000)]);
  assert.equal(cleanLicence({ data: heic.toString("base64") }).contentType, "image/heic");
  assert.throws(() => cleanLicence(undefined), /upload a photo/);
  assert.throws(() => cleanLicence({ data: Buffer.from("MZ" + "x".repeat(2000)).toString("base64") }), /JPEG, PNG or HEIC/);
  assert.throws(() => cleanLicence({ data: "A".repeat(10_000_000) }), /too big/);
});
