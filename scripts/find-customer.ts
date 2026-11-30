// Read-only: what Unleashed holds for a customer, to check codes (e.g. spaces) before an import.
//   npm run find:customer -- "assetlink"         (dev / sandbox, .env)
//   npm run find:customer:live -- "assetlink"    (live, .env.live)
// Lists every customer (incl. obsolete) whose code or name contains the text, and their latest order.
import { loadConfig } from "./config.ts";
import type { UCustomer } from "../src/unleashed/types.ts";

const text = process.argv.slice(2).join(" ").trim();
if (!text) { console.log('Usage: npm run find:customer -- "part of the name or code"'); process.exit(1); }
const { client } = loadConfig();
console.log(`${process.env.IMPORT_TARGET === "live" ? "LIVE" : "DEV"} Unleashed (API ID ending …${(process.env.UNLEASHED_API_ID ?? "").slice(-4)}): customers matching "${text}"…`);
const all = await client.customers({ includeObsolete: true });
const want = text.toLowerCase().replace(/\s+/g, "");
const hits = all.filter((c: UCustomer) => `${c.CustomerCode}|${c.CustomerName ?? ""}`.toLowerCase().replace(/\s+/g, "").includes(want));
if (!hits.length) console.log("  none");
for (const c of hits) {
  console.log(`  Code: [${c.CustomerCode}]  (${c.CustomerCode.includes(" ") ? "has spaces" : "no spaces"})`);
  console.log(`    Name: ${c.CustomerName ?? ""}${c.Obsolete ? "  ** OBSOLETE **" : ""}   Guid: ${c.Guid}`);
  try {
    const r = await client.get<{ Items?: { OrderNumber?: string; OrderDate?: string; Customer?: { CustomerCode?: string } }[] }>("/SalesOrders/1", { customerCode: c.CustomerCode, pageSize: 1 });
    const o = r.Items?.[0];
    console.log(`    Latest sales order: ${o ? `${o.OrderNumber} (order says customer code [${o.Customer?.CustomerCode ?? ""}])` : "none"}`);
  } catch (e) {
    console.log(`    Latest sales order: couldn't read (${(e as Error).message.slice(0, 120)})`);
  }
}
console.log(`(${all.length} customers checked)`);
