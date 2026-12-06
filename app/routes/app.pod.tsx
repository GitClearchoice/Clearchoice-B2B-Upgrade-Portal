import type { ActionFunctionArgs, HeadersFunction, LoaderFunctionArgs } from "react-router";
import { Form, useActionData, useLoaderData, useNavigation } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import { PodError, podPdfUrl, reachedCustomer, resendAllToCustomers, resendPodToCustomer } from "../pod.server";

// Staff page: proofs of delivery sent by drivers (newest first), with the PDF and who was emailed.
// Search by invoice / sales order number, customer or site. PODs that reached only Clearchoice (e.g. sent before
// customer emails worked) can be resent to the customer, one at a time or all together.

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const q = (new URL(request.url).searchParams.get("q") ?? "").trim();
  const pods = await prisma.pod.findMany({
    where: {
      shop: session.shop,
      ...(q ? { OR: ["invoiceNumber", "salesOrderNumber", "customerName", "customerCode", "deliveryName", "driverName"].map((f) => ({ [f]: { contains: q, mode: "insensitive" as const } })) } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: { id: true, invoiceNumber: true, salesOrderNumber: true, tradeOrderId: true, customerName: true, deliveryName: true, driverName: true, note: true, emailedTo: true, createdAt: true, _count: { select: { photos: true } } },
  });
  const appUrl = process.env.SHOPIFY_APP_URL ?? "";
  return {
    q,
    configured: !!process.env.POD_DRIVER_PIN,
    driverUrl: appUrl ? `${appUrl.replace(/\/$/, "")}/pod` : "/pod",
    pods: pods.map((p) => {
      const emailedTo = (p.emailedTo as string[] | null) ?? [];
      return { ...p, createdAt: p.createdAt.toISOString(), emailedTo, toCustomer: reachedCustomer(emailedTo), url: podPdfUrl(p.id, 1), photos: p._count.photos };
    }),
  };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const form = await request.formData();
  if (form.get("intent") === "resend-all") {
    const r = await resendAllToCustomers(session.shop);
    if (!r.count) return { ok: true, message: "Every proof of delivery has already reached a customer." };
    if (!r.started) return { ok: true, message: "Resending is already running. Reload this page in a few minutes to see who was emailed." };
    return { ok: true, message: `Resending ${r.count} proof${r.count === 1 ? "" : "s"} of delivery to the customers, one at a time. Reload this page in a few minutes to see who was emailed.` };
  }
  const id = String(form.get("id") ?? "");
  const pod = await prisma.pod.findFirst({ where: { id, shop: session.shop }, select: { id: true } });
  if (!pod) return { ok: false, message: "That proof of delivery can't be found." };
  try {
    const r = await resendPodToCustomer(pod.id);
    if (r.sent.length) return { ok: true, message: `${r.reference}: sent to ${r.sent.join(", ")}.` };
    if (!r.found) return { ok: false, message: `${r.reference}: no customer email was found. Add one to the customer in Unleashed (or a site manager in the portal), then try again.` };
    return { ok: false, message: `${r.reference}: couldn't be sent to the customer (see the Render log for the reason), or it has already reached them.` };
  } catch (e) {
    if (e instanceof PodError) return { ok: false, message: e.message };
    throw e;
  }
};

const when = (iso: string) => new Date(iso).toLocaleString("en-AU", { timeZone: "Australia/Sydney", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

export default function PodPage() {
  const data = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const nav = useNavigation();
  const busy = nav.state !== "idle" && nav.formMethod === "POST";
  const notReached = data.pods.filter((p) => !p.toCustomer).length;
  return (
    <s-page heading="Proof of delivery">
      <s-section heading="Drivers' page">
        <s-paragraph>
          Drivers open <s-link href={data.driverUrl} target="_blank">{data.driverUrl}</s-link> on their phone (save it to the home screen), sign in
          with the driver PIN, enter the invoice number from the docket, take up to 3 photos and press Send. The site's managers and the
          head-office admin get an email with the photos and a PDF; for orders not placed in the portal, the Unleashed customer's email.
        </s-paragraph>
        {!data.configured && <s-banner tone="warning">Set POD_DRIVER_PIN in Render (Environment) to switch the drivers' page on.</s-banner>}
      </s-section>
      <s-section heading="Sent">
        {result && <s-banner tone={result.ok ? "success" : "warning"}>{result.message}</s-banner>}
        {notReached > 0 && (
          <Form method="post">
            <input type="hidden" name="intent" value="resend-all" />
            <s-stack direction="inline" gap="base" alignItems="center">
              <s-paragraph>{notReached} shown here reached only Clearchoice.</s-paragraph>
              <s-button type="submit" disabled={busy}>Resend all not sent to a customer</s-button>
            </s-stack>
          </Form>
        )}
        <Form method="get">
          <s-stack direction="inline" gap="base" alignItems="end">
            <s-text-field label="Search invoice, order, customer, site or driver" name="q" value={data.q} />
            <s-button type="submit">Search</s-button>
          </s-stack>
        </Form>
        {!data.pods.length && <s-paragraph>No proofs of delivery{data.q ? ` match "${data.q}"` : " yet"}.</s-paragraph>}
        {data.pods.length > 0 && (
          <s-table>
            <s-table-header-row>
              <s-table-header>Delivered</s-table-header>
              <s-table-header>Invoice / order</s-table-header>
              <s-table-header>Customer · site</s-table-header>
              <s-table-header>Driver</s-table-header>
              <s-table-header>Emailed to</s-table-header>
              <s-table-header>PDF</s-table-header>
            </s-table-header-row>
            <s-table-body>
              {data.pods.map((p) => (
                <s-table-row key={p.id}>
                  <s-table-cell>{when(p.createdAt)}</s-table-cell>
                  <s-table-cell>{[p.invoiceNumber, p.salesOrderNumber].filter(Boolean).join(" · ")}{p.tradeOrderId ? " (portal)" : ""}</s-table-cell>
                  <s-table-cell>{[p.customerName, p.deliveryName].filter(Boolean).join(" · ")}</s-table-cell>
                  <s-table-cell>{p.driverName}{p.note ? ` – ${p.note}` : ""}</s-table-cell>
                  <s-table-cell>
                    {p.emailedTo.length ? p.emailedTo.join(", ") : "Not sent"}
                    {!p.toCustomer && (
                      <Form method="post">
                        <input type="hidden" name="id" value={p.id} />
                        <s-button type="submit" variant="tertiary" disabled={busy}>Resend to customer</s-button>
                      </Form>
                    )}
                  </s-table-cell>
                  <s-table-cell>{p.url ? <s-link href={p.url} target="_blank">{`Open (${p.photos} photo${p.photos === 1 ? "" : "s"})`}</s-link> : "–"}</s-table-cell>
                </s-table-row>
              ))}
            </s-table-body>
          </s-table>
        )}
      </s-section>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => boundary.headers(headersArgs);
