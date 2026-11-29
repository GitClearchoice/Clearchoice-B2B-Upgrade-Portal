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

import { DEFAULT_FEEDBACK_LIMITS, feedbackLimitHit, feedbackLimits } from "../src/b2b/feedback.ts";

test("limits come from env, with defaults; 0 turns one off; bad values ignored", () => {
  assert.deepEqual(feedbackLimits({}), DEFAULT_FEEDBACK_LIMITS);
  assert.deepEqual(feedbackLimits({ FEEDBACK_LIMIT_PER_PERSON: "3", FEEDBACK_LIMIT_PER_COMPANY: "0", FEEDBACK_LIMIT_PER_DAY: "-5", FEEDBACK_MIN_SECONDS_BETWEEN: "abc" }), {
    perPerson: 3, perCompany: 0, perStore: DEFAULT_FEEDBACK_LIMITS.perStore, gapSeconds: DEFAULT_FEEDBACK_LIMITS.gapSeconds,
  });
});

test("which limit stops a message", () => {
  const l = { perPerson: 5, perCompany: 20, perStore: 100, gapSeconds: 60 };
  const now = new Date("2026-11-29T10:00:00Z");
  const u = (o: Partial<{ person: number; company: number; store: number; lastByPerson: Date | null }>) => ({ person: 0, company: 0, store: 0, lastByPerson: null, ...o });
  assert.equal(feedbackLimitHit(u({}), l, now), null);
  assert.equal(feedbackLimitHit(u({ lastByPerson: new Date(now.getTime() - 30_000) }), l, now), "wait");
  assert.equal(feedbackLimitHit(u({ lastByPerson: new Date(now.getTime() - 61_000), person: 4 }), l, now), null);
  assert.equal(feedbackLimitHit(u({ person: 5 }), l, now), "person");
  assert.equal(feedbackLimitHit(u({ person: 1, company: 20 }), l, now), "company");
  assert.equal(feedbackLimitHit(u({ store: 100 }), l, now), "store");
  assert.equal(feedbackLimitHit(u({ person: 99, company: 99, store: 999, lastByPerson: now }), { perPerson: 0, perCompany: 0, perStore: 0, gapSeconds: 0 }, now), null);
});
