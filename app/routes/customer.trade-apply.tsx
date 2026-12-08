import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { authenticate, unauthenticated } from "../shopify.server";
import { handleCustomer, json } from "../customer-auth.server";
import { graphqlFor, emailer } from "../orders.server";
import { TradeApplicationError, applicationLimitHit, cleanLicence, cleanTradeApplication } from "../../src/b2b/tradeApplication.ts";
import { tradeApplicationEmail, tradeApplicationReceivedEmail } from "../../src/email/templates.ts";

// POST from the Company Management page's "Apply here" form (customers who aren't on a trade account).
// GET returns the logged-in customer's name and email to fill the form in.
// The driver licence photo is attached to the staff email only; it isn't saved anywhere by the app.
// Emailed to TRADE_APPLICATION_EMAIL if set, else STAFF_EMAIL (Reply-To the customer); the customer gets a receipt.

const CUSTOMER_QUERY = `#graphql
  query ApplicantCustomer($id: ID!) {
    customer(id: $id) {
      id
      displayName
      email: defaultEmailAddress { emailAddress }
      phone: defaultPhoneNumber { phoneNumber }
    }
  }`;

interface ApplicantData {
  customer: { id: string; displayName: string; email: { emailAddress: string } | null; phone: { phoneNumber: string } | null } | null;
}

async function applicant(request: Request) {
  const { sessionToken, cors } = await authenticate.public.customerAccount(request);
  const dest = String(sessionToken.dest ?? "");
  const shop = dest.startsWith("http") ? new URL(dest).hostname : dest;
  const sub = String(sessionToken.sub ?? "");
  const id = /^gid:\/\/shopify\/Customer\/\d+$/.test(sub) ? sub : /^\d+$/.test(sub) ? `gid://shopify/Customer/${sub}` : null;
  let customer: ApplicantData["customer"] = null;
  if (id) {
    const { admin } = await unauthenticated.admin(shop);
    try {
      customer = (await graphqlFor(admin)<ApplicantData>(CUSTOMER_QUERY, { id })).customer;
    } catch (e) {
      console.warn(`[trade-apply] couldn't look up ${id}: ${(e as Error).message}`);
    }
  }
  return { cors: cors as (r: Response) => Response, shop, customer };
}

// Flood guard (kept in memory; resets on restart, which is fine for this).
const lastByCustomer = new Map<string, number>();
let today = { day: "", count: 0 };

export const loader = ({ request }: LoaderFunctionArgs) =>
  handleCustomer(request, "trade-apply", async () => {
    const { cors, customer } = await applicant(request);
    if (!customer) return cors(json({ name: "", email: "", phone: "" }));
    return cors(json({ name: customer.displayName ?? "", email: customer.email?.emailAddress ?? "", phone: customer.phone?.phoneNumber ?? "" }));
  });

export const action = ({ request }: ActionFunctionArgs) =>
  handleCustomer(request, "trade-apply", async () => {
    const { cors, shop, customer } = await applicant(request);
    const email = customer?.email?.emailAddress;
    if (!customer || !email) return cors(json({ error: "Please log in with an email address to apply, or call us on (02) 9557 0111." }, 403));
    let body: unknown;
    try { body = await request.json(); } catch { return cors(json({ error: "Bad request" }, 400)); }
    let a, licence;
    try {
      a = cleanTradeApplication(body);
      licence = cleanLicence((body as { licence?: unknown } | null)?.licence);
    } catch (e) {
      if (e instanceof TradeApplicationError) return cors(json({ error: e.message }, 400));
      throw e;
    }
    const now = Date.now();
    const day = new Date(now).toLocaleDateString("en-CA", { timeZone: "Australia/Sydney" });
    if (today.day !== day) today = { day, count: 0 };
    const hit = applicationLimitHit({ lastByCustomer: lastByCustomer.get(customer.id) ?? null, todayForStore: today.count }, now);
    if (hit) return cors(json({ error: hit }, 429));

    const to = process.env.TRADE_APPLICATION_EMAIL || process.env.STAFF_EMAIL;
    if (!to) {
      console.error("[trade-apply] no TRADE_APPLICATION_EMAIL or STAFF_EMAIL set");
      return cors(json({ error: "Sorry, applications can't be sent online right now. Please call us on (02) 9557 0111." }, 500));
    }
    const numericId = customer.id.split("/").pop();
    const e = tradeApplicationEmail({
      ...a,
      customerName: customer.displayName,
      customerEmail: email,
      customerAdminUrl: `https://admin.shopify.com/store/${shop.replace(/\.myshopify\.com$/, "")}/customers/${numericId}`,
    });
    try {
      await emailer().send({ to, subject: e.subject, html: e.html, text: e.text, tag: "trade-application", replyTo: email, attachments: [licence] });
    } catch (err) {
      console.error(`[trade-apply] staff email: ${(err as Error).message}`);
      return cors(json({ error: "Sorry, your application couldn't be sent. Please try again, or call us on (02) 9557 0111." }, 502));
    }
    lastByCustomer.set(customer.id, now);
    today.count++;
    console.log(`[trade-apply] ${a.businessName} (${email}) sent to ${to}`);
    const r = tradeApplicationReceivedEmail({ name: a.contactName, businessName: a.businessName });
    await emailer()
      .send({ to: email, subject: r.subject, html: r.html, text: r.text, tag: "trade-application-receipt" })
      .catch((err) => console.error(`[trade-apply] receipt to ${email}: ${err.message}`));
    return cors(json({ ok: true, message: "Thanks, we've received your application. Our team will be in touch shortly, and we've emailed you a copy." }));
  });
