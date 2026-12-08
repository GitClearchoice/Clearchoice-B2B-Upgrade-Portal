// "Apply for a trade account": the form retail customers see on Company Management.
// Checked here (pure, tested), emailed to staff by app/trade-application.server.ts.

export class TradeApplicationError extends Error {}

export const SPEND_OPTIONS = ["Under $500", "$500 – $2,000", "$2,000 – $5,000", "$5,000 – $10,000", "Over $10,000"] as const;

export interface TradeApplication {
  businessName: string;
  abn: string; // 11 digits, formatted "12 345 678 901"
  contactName: string;
  phone: string;
  address: string;
  sites: string;
  monthlySpend: string;
  message: string;
}

const text = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** The ABN check-digit test (ATO): weights 10,1,3,…,19 on the digits with 1 taken off the first; total divisible by 89. */
export function validAbn(digits: string): boolean {
  if (!/^\d{11}$/.test(digits)) return false;
  const w = [10, 1, 3, 5, 7, 9, 11, 13, 15, 17, 19];
  const d = digits.split("").map(Number);
  d[0] -= 1;
  return d.reduce((s, n, i) => s + n * w[i], 0) % 89 === 0;
}

export function cleanTradeApplication(raw: unknown): TradeApplication {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const a: TradeApplication = {
    businessName: text(r.businessName, 200),
    abn: String(r.abn ?? "").replace(/\D/g, ""),
    contactName: text(r.contactName, 200),
    phone: text(r.phone, 40),
    address: text(r.address, 400),
    sites: text(r.sites, 40),
    monthlySpend: text(r.monthlySpend, 40),
    message: String(r.message ?? "").trim().slice(0, 4000),
  };
  if (a.businessName.length < 2) throw new TradeApplicationError("Enter your business name.");
  if (!validAbn(a.abn)) throw new TradeApplicationError("Enter a valid 11-digit ABN.");
  if (a.contactName.length < 2) throw new TradeApplicationError("Enter a contact name.");
  if (a.phone.replace(/\D/g, "").length < 8) throw new TradeApplicationError("Enter a phone number.");
  if (a.address.length < 8) throw new TradeApplicationError("Enter your business address.");
  if (a.monthlySpend && !(SPEND_OPTIONS as readonly string[]).includes(a.monthlySpend)) a.monthlySpend = "";
  a.abn = `${a.abn.slice(0, 2)} ${a.abn.slice(2, 5)} ${a.abn.slice(5, 8)} ${a.abn.slice(8)}`;
  return a;
}

/** Simple flood guard: one application per customer per 10 minutes, and a daily cap for the store. */
export function applicationLimitHit(
  p: { lastByCustomer: number | null; todayForStore: number },
  now: number,
  perDay = 50,
): string | null {
  if (p.lastByCustomer && now - p.lastByCustomer < 10 * 60_000) return "Thanks, we've already received your application. We'll be in touch soon.";
  if (p.todayForStore >= perDay) return "Sorry, we can't take applications online right now. Please call us on (02) 9557 0111.";
  return null;
}
