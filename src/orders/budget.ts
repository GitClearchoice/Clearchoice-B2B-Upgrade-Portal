// Site budgets (HANDOVER "Decisions"): a monthly total per delivery site, goods only (ex GST, ex
// freight), Sydney calendar month. Orders that would take a site over its budget go to the
// head-office admin for approval. A site with no budget has no limit.

/** "YYYY-MM" of the given instant in Australia/Sydney. */
export function sydneyMonth(at: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney", year: "numeric", month: "2-digit" }).format(at);
}

/** UTC instant of local midnight on the given Sydney date. */
function sydneyMidnight(y: number, m: number, d: number): Date {
  // Start from midnight UTC and correct by Sydney's offset at that moment (twice, for DST edges).
  let t = Date.UTC(y, m - 1, d);
  for (let i = 0; i < 2; i++) {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Australia/Sydney", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(new Date(t));
    const get = (k: string) => Number(parts.find((p) => p.type === k)!.value);
    const shown = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"));
    t -= shown - Date.UTC(y, m - 1, d);
  }
  return new Date(t);
}

/** [start, end) of a Sydney calendar month, as UTC instants. */
export function sydneyMonthRange(month: string): { start: Date; end: Date } {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const next = m === 12 ? [y + 1, 1] : [y, m + 1];
  return { start: sydneyMidnight(y, m, 1), end: sydneyMidnight(next[0]!, next[1]!, 1) };
}

/**
 * A date range picked by the customer ("YYYY-MM-DD", Sydney dates, both days included) as UTC instants
 * [start, end). Either end may be left out (from the first order / up to today). Returns null when
 * neither is given; throws on a bad date, a "to" before "from", or a range over 5 years.
 */
export function parseDateRange(from: string | null | undefined, to: string | null | undefined, now = new Date()): { from: string | null; to: string | null; start: Date; end: Date } | null {
  const f = (from ?? "").trim();
  const t = (to ?? "").trim();
  if (!f && !t) return null;
  const day = (s: string, what: string) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    const d = m && new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!));
    if (!m || !d || d.getUTCMonth() !== +m[2]! - 1 || d.getUTCDate() !== +m[3]!) throw new RangeError(`The ${what} date isn't a real date`);
    return [+m[1]!, +m[2]!, +m[3]!] as const;
  };
  const start = f ? sydneyMidnight(...day(f, "From")) : new Date(Date.UTC(2000, 0, 1));
  let end: Date;
  if (t) {
    const [y, m, d] = day(t, "To");
    const next = new Date(Date.UTC(y, m - 1, d + 1));
    end = sydneyMidnight(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate());
  } else {
    end = new Date(now.getTime() + 24 * 3600_000);
  }
  if (end <= start) throw new RangeError("The To date is before the From date");
  if (f && t && end.getTime() - start.getTime() > 5 * 366 * 24 * 3600_000) throw new RangeError("Please choose a range of 5 years or less");
  return { from: f || null, to: t || null, start, end };
}

/** "3 Oct 2026" for a "YYYY-MM-DD" date. */
export function dayLabel(date: string): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString("en-AU", { month: "long", year: "numeric", timeZone: "UTC" });
}

export interface BudgetRepo {
  /** The site's budget for the month: that month's amount if set, else the site's default; null = no limit. */
  budgetFor(shop: string, locationId: string, month: string): Promise<number | null>;
  /**
   * Goods ex GST of the site's orders placed in the month: `committed` = sent or on their way to
   * Unleashed (incl. approved), `awaitingApproval` = waiting for the head-office admin.
   */
  spendFor(shop: string, locationId: string, month: string): Promise<{ committed: number; awaitingApproval: number }>;
}

export interface BudgetStatus {
  month: string;
  budget: number | null;
  committed: number;
  awaitingApproval: number;
  /** budget − committed (null when there's no budget). */
  remaining: number | null;
}

export async function budgetStatus(repo: BudgetRepo, shop: string, locationId: string, at: Date): Promise<BudgetStatus> {
  const month = sydneyMonth(at);
  const [budget, spend] = await Promise.all([repo.budgetFor(shop, locationId, month), repo.spendFor(shop, locationId, month)]);
  return {
    month,
    budget,
    committed: cents(spend.committed),
    awaitingApproval: cents(spend.awaitingApproval),
    remaining: budget == null ? null : cents(budget - spend.committed),
  };
}

/** Would this order take the site over its budget? Orders awaiting approval don't count until approved. */
export function needsApproval(status: BudgetStatus, orderExGst: number): boolean {
  if (status.budget == null) return false;
  return Math.round((status.committed + orderExGst) * 100) > Math.round(status.budget * 100);
}

const cents = (n: number) => Math.round(n * 100) / 100;

/** "YYYY-MM" n months after (or before, if negative) the given month. */
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const i = y * 12 + (m - 1) + n;
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
}

/** Short label for table headings: "Dec 2026". */
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function shortMonthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return `${MONTHS[m - 1]} ${y}`; // fixed names: en-AU gives "June"/"Sept"
}

/**
 * Australian financial-year quarter (FY runs 1 July – 30 June and is named by the year it ends):
 * Q1 Jul–Sep, Q2 Oct–Dec, Q3 Jan–Mar, Q4 Apr–Jun. "FY2027-Q2" = Oct–Dec 2026.
 */
export interface Quarter {
  key: string;
  label: string;
  months: [string, string, string];
}

export function quarterOf(month: string): Quarter {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const fy = m >= 7 ? y + 1 : y;
  const q = Math.floor(((m + 5) % 12) / 3) + 1; // Jul→1 … Jun→4
  const first = addMonths(`${fy - 1}-07`, (q - 1) * 3);
  const months: [string, string, string] = [first, addMonths(first, 1), addMonths(first, 2)];
  const short = (mm: string) => shortMonthLabel(mm).split(" ")[0];
  const lastYear = months[2].slice(0, 4);
  return { key: `FY${fy}-Q${q}`, label: `Q${q} FY${fy} (${short(months[0])}–${short(months[2])} ${lastYear})`, months };
}

/** Parses "FY2027-Q2"; null if it isn't one. */
export function parseQuarter(key: string | null | undefined): Quarter | null {
  const m = /^FY(\d{4})-Q([1-4])$/.exec(key ?? "");
  return m ? quarterOf(addMonths(`${Number(m[1]) - 1}-07`, (Number(m[2]) - 1) * 3)) : null;
}

/** Australian financial year (1 Jul – 30 Jun), named by the year it ends: "FY2027" = Jul 2026 – Jun 2027. */
export interface FinancialYear {
  key: string;
  label: string;
  months: string[]; // 12 x "YYYY-MM", Jul … Jun
}

export function financialYearOf(month: string): FinancialYear {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const fy = m >= 7 ? y + 1 : y;
  return financialYear(fy);
}

export function financialYear(fy: number): FinancialYear {
  const months = Array.from({ length: 12 }, (_, i) => addMonths(`${fy - 1}-07`, i));
  return { key: `FY${fy}`, label: `FY${fy} (Jul ${fy - 1} – Jun ${fy})`, months };
}

/** Parses "FY2027"; null if it isn't one. */
export function parseFinancialYear(key: string | null | undefined): FinancialYear | null {
  const m = /^FY(\d{4})$/.exec(key ?? "");
  return m ? financialYear(Number(m[1])) : null;
}
