// Proof of delivery (POD): rules shared by the driver page, the emails and the downloads.
import { createHmac, timingSafeEqual } from "node:crypto";

export const MAX_PHOTOS = 3;
/** Per photo, after the driver's phone has shrunk it (the page sends ~1600px JPEGs, usually 200–600 KB). */
export const MAX_PHOTO_BYTES = 4 * 1024 * 1024;

export class PodError extends Error {}

/**
 * The number the driver typed from the docket: "12345", "si-12345", "SI-00012345" or "SO-12345".
 * At Clearchoice an order's invoice and sales order share the digits (SI-00012345 = SO-00012345), so
 * both numbers are worked out; the lookup tries the invoice first, then the sales order.
 * Unleashed pads them to 8 digits. Retail orders that came from Shopify through the Unleashed integration can
 * keep a short number ("SO-2407"), so `short` gives the unpadded numbers to try as well (null if typed with 8+).
 */
export function parseDocketNumber(raw: unknown): {
  invoiceNumber: string;
  orderNumber: string;
  typed: "invoice" | "order" | null;
  short: { invoiceNumber: string; orderNumber: string } | null;
} {
  const s = String(raw ?? "").trim().toUpperCase().replace(/\s+/g, "");
  const m = /^(?:(SI|SO)-?)?(\d{1,10})$/.exec(s);
  if (!m) throw new PodError("Enter the invoice or sales order number from the docket, e.g. 12345");
  const digits = m[2]!.padStart(8, "0");
  const bare = m[2]!.replace(/^0+(?=\d)/, "");
  return {
    invoiceNumber: `SI-${digits}`,
    orderNumber: `SO-${digits}`,
    typed: m[1] === "SO" ? "order" : m[1] === "SI" ? "invoice" : null,
    short: bare.length < 8 ? { invoiceNumber: `SI-${bare}`, orderNumber: `SO-${bare}` } : null,
  };
}

/** What kind of image the bytes are (by their first bytes, not the file name). */
export function imageType(bytes: Uint8Array): "image/jpeg" | "image/png" | "image/webp" | null {
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  if (bytes.length > 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP") return "image/webp";
  return null;
}

export function checkPhotos(photos: Uint8Array[]): { bytes: Uint8Array; mime: string }[] {
  if (!photos.length) throw new PodError("Take at least one photo");
  if (photos.length > MAX_PHOTOS) throw new PodError(`At most ${MAX_PHOTOS} photos`);
  return photos.map((b, i) => {
    if (b.length > MAX_PHOTO_BYTES) throw new PodError(`Photo ${i + 1} is too large. Please take it again.`);
    const mime = imageType(b);
    // JPEG or PNG only: they go into the POD PDF too (the driver page always sends JPEG).
    if (!mime || mime === "image/webp") throw new PodError(`Photo ${i + 1} isn't a photo (JPEG or PNG)`);
    return { bytes: b, mime };
  });
}

/** Everyone to email, once each, ignoring case and blanks. */
export function uniqueEmails(list: (string | null | undefined)[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of list) {
    const e = (raw ?? "").trim();
    if (!e || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) || seen.has(e.toLowerCase())) continue;
    seen.add(e.toLowerCase());
    out.push(e);
  }
  return out;
}

// ---------- signed values (HMAC with the app secret)

const mac = (secret: string, what: string) => createHmac("sha256", secret).update(what).digest("base64url");
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Download link signature for a POD's PDF, valid until `exp` (unix seconds). */
export function podLinkSig(secret: string, podId: string, exp: number) {
  return mac(secret, `pod:${podId}:${exp}`);
}
export function verifyPodLink(secret: string, podId: string, exp: number, sig: string, now = Date.now()): boolean {
  if (!secret || !exp || exp * 1000 < now) return false;
  return same(podLinkSig(secret, podId, exp), sig);
}

/** Driver login cookie value: "<exp>.<sig>", valid 30 days; changing POD_DRIVER_PIN signs everyone out. */
export function driverToken(secret: string, pin: string, now = Date.now()): string {
  const exp = Math.floor(now / 1000) + 30 * 86_400;
  return `${exp}.${mac(secret, `driver:${pin}:${exp}`)}`;
}
export function verifyDriverToken(secret: string, pin: string, token: string | null | undefined, now = Date.now()): boolean {
  if (!secret || !pin || !token) return false;
  const [expS, sig] = token.split(".");
  const exp = Number(expS);
  if (!exp || !sig || exp * 1000 < now) return false;
  return same(mac(secret, `driver:${pin}:${exp}`), sig);
}
