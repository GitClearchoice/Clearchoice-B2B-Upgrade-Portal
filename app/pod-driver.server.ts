// Driver sign-in for the proof of delivery page: one shared PIN (POD_DRIVER_PIN), kept in a cookie for
// 30 days. Wrong PINs are limited per IP address.
import { driverToken, verifyDriverToken } from "../src/pod/pod.ts";

const COOKIE = "cc_pod_driver";
const secret = () => process.env.SHOPIFY_API_SECRET ?? "";
const pin = () => (process.env.POD_DRIVER_PIN ?? "").trim();

export const podConfigured = () => !!pin() && !!secret();

function cookieValue(request: Request): string | null {
  const m = new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`).exec(request.headers.get("cookie") ?? "");
  return m ? decodeURIComponent(m[1]!) : null;
}

export function isDriver(request: Request): boolean {
  return podConfigured() && verifyDriverToken(secret(), pin(), cookieValue(request));
}

export function loginCookie(): string {
  return `${COOKIE}=${encodeURIComponent(driverToken(secret(), pin()))}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${30 * 86_400}`;
}
export function logoutCookie(): string {
  return `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

const attempts = new Map<string, { n: number; until: number }>();
const ipOf = (request: Request) => (request.headers.get("x-forwarded-for") ?? "").split(",")[0]!.trim() || "local";

/** Checks a PIN. After 8 wrong tries from one address, that address waits 15 minutes. */
export function checkPin(request: Request, given: string): "ok" | "wrong" | "locked" {
  const ip = ipOf(request);
  const now = Date.now();
  const a = attempts.get(ip);
  if (a && a.n >= 8 && a.until > now) return "locked";
  if (podConfigured() && given.trim() === pin()) {
    attempts.delete(ip);
    return "ok";
  }
  const n = a && a.until > now ? a.n + 1 : 1;
  attempts.set(ip, { n, until: now + 15 * 60_000 });
  return n >= 8 ? "locked" : "wrong";
}

export function jsonReply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store" } });
}
