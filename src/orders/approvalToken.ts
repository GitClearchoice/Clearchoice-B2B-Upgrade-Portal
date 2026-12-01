// Approval links in emails carry a signed token, so only someone with the email can approve or
// decline. Token = expiry (unix seconds) + HMAC-SHA256(secret, orderId:expiry), base64url.
import { createHmac, timingSafeEqual } from "node:crypto";

const DAY = 86_400;

/**
 * @param who the email of the head-office admin the link is for (each admin gets their own link, so the
 * order records who approved it). Token: "<exp>.<sig>" or "<exp>.<who, base64url>.<sig>".
 */
export function approvalToken(orderId: string, secret: string, validDays = 30, now = Date.now(), who?: string | null): string {
  if (!secret) throw new Error("Approval links need a secret (SHOPIFY_API_SECRET)");
  const exp = Math.floor(now / 1000) + validDays * DAY;
  const w = (who ?? "").trim().toLowerCase();
  return w ? `${exp}.${Buffer.from(w).toString("base64url")}.${sign(orderId, exp, secret, w)}` : `${exp}.${sign(orderId, exp, secret)}`;
}

export function verifyApprovalToken(orderId: string, token: string, secret: string, now = Date.now()): "ok" | "expired" | "invalid" {
  return readApprovalToken(orderId, token, secret, now).status;
}

/** Checks the token and says whose link it is (null for links made before per-admin links). */
export function readApprovalToken(orderId: string, token: string, secret: string, now = Date.now()): { status: "ok" | "expired" | "invalid"; who: string | null } {
  const m = /^(\d{9,12})\.(?:([A-Za-z0-9_-]{4,400})\.)?([A-Za-z0-9_-]{20,})$/.exec(token ?? "");
  if (!m || !secret) return { status: "invalid", who: null };
  const exp = Number(m[1]);
  const who = m[2] ? Buffer.from(m[2], "base64url").toString("utf8") : null;
  const want = Buffer.from(sign(orderId, exp, secret, who ?? undefined));
  const got = Buffer.from(m[3]!);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return { status: "invalid", who: null };
  return { status: exp * 1000 < now ? "expired" : "ok", who };
}

function sign(orderId: string, exp: number, secret: string, who?: string): string {
  return createHmac("sha256", secret).update(who ? `approve:${orderId}:${exp}:${who}` : `approve:${orderId}:${exp}`).digest("base64url");
}
