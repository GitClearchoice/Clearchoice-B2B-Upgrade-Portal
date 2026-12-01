import type { LoaderFunctionArgs } from "react-router";
import { unauthenticated } from "../shopify.server";
import { graphqlFor, orderDeps } from "../orders.server";
import { headOfficeScope } from "../../src/orders/placeOrder.ts";
import { exportBudgetsCsv, exportCsv, exportYearCsv, verifyExport } from "../customer-budgets.server";

// CSV downloads from the customer account "Site budgets" page, opened with a signed link that's valid
// for 15 minutes: kind=orders (order history for a financial year, optionally one site) or
// kind=budgets (the sites' budgets for a quarter, the same file the page imports) or kind=year (the
// year summary report: months, then each site's totals).
export const loader = async ({ request }: LoaderFunctionArgs) => {
  const q = new URL(request.url).searchParams;
  if (!verifyExport(process.env.SHOPIFY_API_SECRET ?? "", q)) {
    return new Response("This download link has expired. Go back to Site budgets and tap the download button again.", { status: 403, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
  const shop = q.get("shop")!;
  const company = q.get("company")!;
  const kind = q.get("kind");
  const gql = graphqlFor((await unauthenticated.admin(shop)).admin);
  // A head-office admin of only some sites: their sites only (worked out now, in case it changed).
  const who = q.get("who");
  let only: string[] | null = null;
  if (who) {
    const scope = await headOfficeScope(orderDeps(gql), company, who);
    if (!scope) return new Response("You're no longer a head-office admin.", { status: 403, headers: { "Content-Type": "text/plain; charset=utf-8" } });
    only = scope.sites;
  }
  const { filename, csv } =
    kind === "budgets"
      ? await exportBudgetsCsv(shop, gql, company, q.get("quarter"), only)
      : kind === "year"
        ? await exportYearCsv(shop, gql, company, q.get("fy"), q.get("site"), only)
        : await exportCsv(shop, gql, company, q.get("fy")!, q.get("site"), (q.get("sites") ?? "").split(",").filter(Boolean), { from: q.get("from"), to: q.get("to") }, only);
  return new Response(csv, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${filename}"`, "Cache-Control": "private, no-store" },
  });
};
