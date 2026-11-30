// Step 2: create the reviewed trade customers in Shopify as companies, sites and head-office admins.
//   npm run import:companies                       dry run for everyone with Include = Y (no changes)
//   npm run import:companies -- --only CODE        dry run for one customer
//   npm run import:companies -- --only CODE --apply    really create one customer (do this first)
//   npm run import:companies -- --apply            really create everyone with Include = Y
// Safe to re-run: it only adds what's missing and never deletes. Report: data/import-report.csv
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { parseCsvObjects, toCsv } from "../src/b2b/csv.ts";
import {
  applyCompany, findCompany, loadPaymentTermsTemplates, planCompany, planGroup, reasonCounts, REPORT_HEADER, reportRow, SKIPPED_HEADER, skippedRows,
  type CompanyPlan, type ImportResult,
} from "../src/b2b/import.ts";
import { ShopifyAdmin } from "../src/shopify/client.ts";
import { PostcodeLookup } from "../src/b2b/address.ts";
import { loadConfig } from "./config.ts";

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const onlyIdx = args.indexOf("--only");
const only = onlyIdx >= 0 ? args[onlyIdx + 1] : undefined;
if (onlyIdx >= 0 && !only) { console.log("--only needs a customer code (use quotes if it has spaces)"); process.exit(1); }

const shop = process.env.SHOPIFY_SHOP;
if (!shop) { console.log("Set SHOPIFY_SHOP, SHOPIFY_CLIENT_ID and SHOPIFY_CLIENT_SECRET in .env"); process.exit(1); }
const admin = new ShopifyAdmin({
  shop,
  clientId: process.env.SHOPIFY_CLIENT_ID,
  clientSecret: process.env.SHOPIFY_CLIENT_SECRET,
  accessToken: process.env.SHOPIFY_ACCESS_TOKEN || undefined,
  apiVersion: process.env.SHOPIFY_API_VERSION || undefined,
});
const defaultNetDays = Number(process.env.DEFAULT_NET_DAYS ?? 30);

// Who to import
const csvPath = process.env.TRADE_CSV_PATH ?? "data/trade-customers.csv";
let codes: string[] = [];
try {
  const rows = parseCsvObjects(await readFile(csvPath, "utf8"));
  codes = rows.filter((r) => /^y(es)?$/i.test(r["Include"] ?? "")).map((r) => r["Customer Code"]).filter(Boolean);
} catch {
  console.log(`Can't read ${csvPath}. Run: npm run trade:candidates${process.env.IMPORT_TARGET === "live" ? ":live" : ""}`);
  process.exit(1);
}
// Groups: several Unleashed customers run by one person → one Shopify company (config/company-groups.csv).
const groups = new Map<string, string[]>();
try {
  for (const r of parseCsvObjects(await readFile(process.env.GROUPS_CSV_PATH ?? "config/company-groups.csv", "utf8"))) {
    const g = r["Group Name"], c = r["Customer Code"];
    if (g && c) groups.set(g, [...(groups.get(g) ?? []), c]);
  }
} catch {}
const groupOf = new Map<string, string>();
for (const [g, members] of groups) for (const c of members) groupOf.set(c, g);

if (only) {
  const isGroup = groups.has(only) || groupOf.has(only);
  if (!isGroup && !codes.includes(only)) console.log(`Note: ${only} isn't marked Include = Y in ${csvPath}; importing it anyway because you asked for it.`);
  codes = groups.has(only) ? [...groups.get(only)!] : [only];
}
if (!codes.length) { console.log("No customers marked Include = Y."); process.exit(0); }

console.log(`${process.env.IMPORT_TARGET === "live" ? "LIVE: " : ""}${apply ? "APPLYING to" : "Dry run against"} ${admin.shopDomain} (list ${csvPath}) for ${codes.length} customer(s)${groups.size ? ` (${groups.size} group(s) from config/company-groups.csv)` : ""}.${apply ? "" : " Nothing will be changed."}`);

const { client } = loadConfig();
console.log("Reading customers and delivery addresses from Unleashed…");
const [customers, delivery] = await Promise.all([
  client.customers({ includeObsolete: true }),
  client.customerDeliveryAddresses(),
]);
const byCode = new Map(customers.map((c) => [c.CustomerCode, c]));
const sitesByCode = new Map(delivery.map((d) => [d.CustomerCode, d.Addresses ?? []]));

// Learn suburb → postcode from every complete address in Unleashed (all customers), to fill in missing postcodes.
const lookup = new PostcodeLookup()
  .learn(customers.flatMap((c) => c.Addresses ?? []))
  .learn(delivery.flatMap((d) => d.Addresses ?? []));
console.log(`Learned postcodes for ${lookup.size} suburbs from existing Unleashed addresses.`);

const mapPath = "data/company-map.json";
let companyMap: Record<string, string> = {};
try { companyMap = JSON.parse(await readFile(mapPath, "utf8")); } catch {}

const templates = await loadPaymentTermsTemplates(admin);
const ctx = { admin, dryRun: !apply, templates, companyMap };

const results: ImportResult[] = [];
const plans: CompanyPlan[] = [];
// Not found: say how many customers were read and which codes look close (spaces, case), so a code changed
// in Excel or in Unleashed is easy to spot.
const squash = (t: string) => t.toLowerCase().replace(/[^a-z0-9]/g, "");
const notFound = (code: string): ImportResult => {
  const close = customers.filter((c) => squash(c.CustomerCode) === squash(code) || squash(c.CustomerName ?? "") === squash(code)).map((c) => `[${c.CustomerCode}]`);
  const note = `not found in Unleashed: no customer code exactly [${code}] among ${customers.length} customers${close.length ? `; close: ${close.join(", ")}` : ""}`;
  console.log(`  ${note}`);
  return { code, name: "", status: "error", companyId: "", sitesCreated: 0, sitesExisting: 0, sitesUpdated: 0, changes: [], sitesSkipped: [], contact: "", paymentTerms: "", notes: [note] };
};

// Work units: single customers, plus one unit per group that has any member in the list.
type Unit = { label: string; plan: () => Promise<CompanyPlan | ImportResult> };
const units: Unit[] = [];
const doneGroups = new Set<string>();
for (const code of codes) {
  const g = groupOf.get(code);
  if (!g) {
    units.push({ label: code, plan: async () => {
      const customer = byCode.get(code);
      return customer ? planCompany(customer, sitesByCode.get(code), defaultNetDays, lookup) : notFound(code);
    } });
    continue;
  }
  if (doneGroups.has(g)) continue;
  doneGroups.add(g);
  units.push({ label: g, plan: async () => {
    const members = [];
    for (const m of groups.get(g)!) {
      const customer = byCode.get(m);
      if (!customer) { console.log(`  Group ${g}: ${m} not found in Unleashed, left out`); continue; }
      // A member imported on its own earlier would keep the admin's email tied up: say so.
      const solo = await findCompany(ctx, m);
      if (solo) console.log(`  Group ${g}: ${m} also exists as its own company in Shopify. Delete that company in Shopify admin so the group can use its admin.`);
      members.push({ code: m, name: (customer.CustomerName ?? m).trim(), plan: planCompany(customer, sitesByCode.get(m), defaultNetDays, lookup) });
    }
    return planGroup(g, members);
  } });
}

for (const [i, unit] of units.entries()) {
  const code = unit.label;
  const planned = await unit.plan();
  if ("status" in planned) { results.push(planned); continue; }
  const plan = planned;
  plans.push(plan);
  const r = await applyCompany(ctx, plan);
  results.push(r);
  const verb = apply ? r.status : r.status === "created" ? "would create" : r.status === "updated" ? "would update" : r.status;
  const otherNotes = r.notes.filter((n) => !n.startsWith("Site ")); // per-site detail goes to the skipped-sites file
  console.log(`[${i + 1}/${units.length}] ${code}: ${verb}, sites +${r.sitesCreated} (${r.sitesExisting} already there${r.sitesSkipped.length ? `, ${r.sitesSkipped.length} skipped` : ""}), admin ${r.contact || "-"}${otherNotes.length ? `\n      ${otherNotes.join("\n      ")}` : ""}`);
  if (apply) await writeFile(mapPath, JSON.stringify(companyMap, null, 2));
}

await mkdir("data", { recursive: true });
const reportPath = apply ? "data/import-report.csv" : "data/import-dry-run.csv";
await writeSafely(reportPath, toCsv([REPORT_HEADER, ...results.map(reportRow)]));
const skipped = plans.flatMap(skippedRows);
if (skipped.length) {
  await writeSafely(process.env.SKIPPED_SITES_PATH ?? "data/skipped-sites.csv", toCsv([SKIPPED_HEADER, ...skipped]));
  console.log(`\n${skipped.length} site(s) skipped because of their address. Most common reasons:`);
  for (const [reason, n] of reasonCounts(plans).slice(0, 6)) console.log(`  ${String(n).padStart(4)}  ${reason}`);
  console.log(`Details (fix these on the customer's Delivery tab in Unleashed, then re-run): ${process.env.SKIPPED_SITES_PATH ?? "data/skipped-sites.csv"}`);
}
const count = (s: string) => results.filter((r) => r.status === s).length;
console.log(`\n${apply ? "Done" : "Dry run done"}: ${count("created")} created, ${count("updated")} updated, ${count("unchanged")} unchanged, ${count("skipped")} skipped, ${count("error")} errors.`);
console.log(`Report: ${reportPath}`);
if (!apply) console.log("Nothing was changed. Add --apply to make these changes.");

/** If Excel has the file open (Windows locks it), save under a new name instead of crashing. */
async function writeSafely(path: string, text: string) {
  try {
    await writeFile(path, text);
  } catch (e) {
    if (!["EBUSY", "EPERM"].includes((e as NodeJS.ErrnoException).code ?? "")) throw e;
    const alt = path.replace(/\.csv$/, `-${new Date().toISOString().replace(/[:.]/g, "-")}.csv`);
    await writeFile(alt, text);
    console.log(`(${path} is open in another program, so this copy was saved as ${alt})`);
  }
}
