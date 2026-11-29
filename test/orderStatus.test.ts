import { test } from "node:test";
import assert from "node:assert/strict";
import { normaliseUnleashedStatus, orderStatusView, statusCheckHours, statusEmailFor } from "../src/orders/orderStatus.ts";

test("buyer-facing status: portal first, then Unleashed", () => {
  assert.deepEqual(orderStatusView("awaiting-approval", null), { label: "Waiting for approval", tone: "warning" });
  assert.deepEqual(orderStatusView("rejected", null), { label: "Declined", tone: "critical" });
  assert.equal(orderStatusView("sent", null).label, "Received by Clearchoice");
  assert.equal(orderStatusView("sent", "Placed").label, "Being processed");
  assert.deepEqual(orderStatusView("sent", "Completed"), { label: "Dispatched", tone: "success" });
  assert.deepEqual(orderStatusView("sent", "Deleted"), { label: "Cancelled", tone: "critical" });
  assert.equal(orderStatusView("sent", "Something new").label, "Something new");
  assert.equal(normaliseUnleashedStatus(" COMPLETED "), "Completed");
  assert.equal(normaliseUnleashedStatus(""), null);
});

test("emails only for dispatched / cancelled, once, not for old orders first seen", () => {
  const now = new Date("2026-11-29T00:00:00Z");
  const placed = new Date("2026-11-20T00:00:00Z");
  assert.equal(statusEmailFor("Placed", "Completed", null, placed, now), "dispatched");
  assert.equal(statusEmailFor("Parked", "Deleted", null, placed, now), "cancelled");
  assert.equal(statusEmailFor("Parked", "Placed", null, placed, now), null);
  assert.equal(statusEmailFor("Placed", "Completed", "Completed", placed, now), null);
  assert.equal(statusEmailFor(null, "Completed", null, placed, now), null, "old order seen for the first time");
  assert.equal(statusEmailFor(null, "Completed", null, new Date("2026-11-28T00:00:00Z"), now), "dispatched", "new order completed before the first check");
  assert.equal(statusEmailFor("Completed", "Completed", null, placed, now), null);
});

test("status check interval: default twice a day, setting 1–168 hours", () => {
  assert.equal(statusCheckHours({}), 12);
  assert.equal(statusCheckHours({ ORDER_STATUS_EVERY_HOURS: "6" }), 6);
  assert.equal(statusCheckHours({ ORDER_STATUS_EVERY_HOURS: "0" }), 12);
  assert.equal(statusCheckHours({ ORDER_STATUS_EVERY_HOURS: "abc" }), 12);
});

test("a proof of delivery makes the order Delivered (the last stage), except when cancelled", () => {
  const at = new Date("2026-11-25T00:00:00Z");
  assert.deepEqual(orderStatusView("sent", "Completed", at), { label: "Delivered", tone: "success" });
  assert.deepEqual(orderStatusView("sent", "Placed", at), { label: "Delivered", tone: "success" }, "POD before Unleashed says completed");
  assert.deepEqual(orderStatusView("sent", null, at), { label: "Delivered", tone: "success" });
  assert.deepEqual(orderStatusView("sent", "Deleted", at), { label: "Cancelled", tone: "critical" });
  assert.equal(orderStatusView("awaiting-approval", null, at).label, "Waiting for approval", "not sent: a POD can't apply");
  const now = new Date("2026-11-29T00:00:00Z");
  assert.equal(statusEmailFor("Placed", "Completed", null, at, now, true), null, "no dispatched email after the POD");
  assert.equal(statusEmailFor("Placed", "Deleted", null, at, now, true), "cancelled");
});
