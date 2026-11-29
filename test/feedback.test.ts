import { test } from "node:test";
import assert from "node:assert/strict";
import { FeedbackError, cleanFeedback, cleanPageUrl } from "../src/b2b/feedback.ts";

test("feedback needs a kind and a real message", () => {
  assert.deepEqual(cleanFeedback({ kind: "problem", message: "  The PO box is cut off  ", pageUrl: "https://shop.test/cart" }), {
    kind: "problem",
    message: "The PO box is cut off",
    pageUrl: "https://shop.test/cart",
  });
  assert.throws(() => cleanFeedback({ kind: "rant", message: "hello there" }), FeedbackError);
  assert.throws(() => cleanFeedback({ kind: "suggestion", message: " ok " }), FeedbackError);
  assert.equal(cleanFeedback({ kind: "other", message: "x".repeat(5000) }).message.length, 4000);
});

test("page links: only http(s), optionally only on the store", () => {
  assert.equal(cleanPageUrl("javascript:alert(1)"), null);
  assert.equal(cleanPageUrl("not a url"), null);
  assert.equal(cleanPageUrl(""), null);
  assert.equal(cleanPageUrl("https://evil.test/x", "clearchoice-upgrade.myshopify.com"), null);
  assert.equal(cleanPageUrl("https://clearchoice-upgrade.myshopify.com/cart", "clearchoice-upgrade.myshopify.com"), "https://clearchoice-upgrade.myshopify.com/cart");
});
