import { test } from "node:test";
import assert from "node:assert/strict";
import { PodError, checkPhotos, driverToken, imageType, parseDocketNumber, podLinkSig, uniqueEmails, verifyDriverToken, verifyPodLink } from "../src/pod/pod.ts";

test("docket numbers: invoice or sales order, tidied to Unleashed's format", () => {
  assert.deepEqual(parseDocketNumber(" si-1234 "), { kind: "invoice", number: "SI-00001234" });
  assert.deepEqual(parseDocketNumber("SI00012345"), { kind: "invoice", number: "SI-00012345" });
  assert.deepEqual(parseDocketNumber("12345"), { kind: "invoice", number: "SI-00012345" });
  assert.deepEqual(parseDocketNumber("so-778"), { kind: "order", number: "SO-00000778" });
  assert.deepEqual(parseDocketNumber("INV-55"), { kind: "invoice", number: "INV-00000055" });
  assert.deepEqual(parseDocketNumber("778", "order"), { kind: "order", number: "SO-00000778" });
  assert.deepEqual(parseDocketNumber("SI-12", "order"), { kind: "invoice", number: "SI-00000012" }, "typed prefix wins");
  assert.throws(() => parseDocketNumber("x", "order"), /sales order number/);
  assert.throws(() => parseDocketNumber("hello"), PodError);
  assert.throws(() => parseDocketNumber(""), PodError);
});

test("photos: 1 to 3, real images, not too big", () => {
  const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2]);
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
  assert.equal(imageType(jpg), "image/jpeg");
  assert.equal(imageType(png), "image/png");
  assert.equal(imageType(new TextEncoder().encode("<html>")), null);
  assert.equal(checkPhotos([jpg, png]).length, 2);
  assert.throws(() => checkPhotos([]), /at least one/);
  assert.throws(() => checkPhotos([jpg, jpg, jpg, jpg]), /At most 3/);
  assert.throws(() => checkPhotos([new TextEncoder().encode("hello world")]), /isn't a photo/);
  const big = new Uint8Array(5 * 1024 * 1024); big.set([0xff, 0xd8, 0xff]);
  assert.throws(() => checkPhotos([big]), /too large/);
});

test("recipients once each", () => {
  assert.deepEqual(uniqueEmails(["a@x.com", "A@X.com", null, "", "not-an-email", "b@y.com.au"]), ["a@x.com", "b@y.com.au"]);
});

test("signed download links and driver login", () => {
  const now = Date.parse("2026-11-29T00:00:00Z");
  const exp = now / 1000 + 3600;
  const sig = podLinkSig("s3cret", "pod1", exp);
  assert.ok(verifyPodLink("s3cret", "pod1", exp, sig, now));
  assert.ok(!verifyPodLink("s3cret", "pod2", exp, sig, now), "other POD");
  assert.ok(!verifyPodLink("s3cret", "pod1", exp, sig, now + 2 * 3600_000), "expired");
  assert.ok(!verifyPodLink("other", "pod1", exp, sig, now));
  const t = driverToken("s3cret", "4321", now);
  assert.ok(verifyDriverToken("s3cret", "4321", t, now));
  assert.ok(!verifyDriverToken("s3cret", "9999", t, now), "PIN changed");
  assert.ok(!verifyDriverToken("s3cret", "4321", t, now + 31 * 86_400_000), "expired");
  assert.ok(!verifyDriverToken("s3cret", "4321", "garbage", now));
});
