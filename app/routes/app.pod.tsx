import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { Form, useLoaderData } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import { podPdfUrl } from "../pod.server";

// Staff page: proofs of delivery sent by drivers (newest first), with the PDF and who was emailed.
// Search by invoice / sales order number, customer or site.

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
    pods: pods.map((p) => ({ ...p, createdAt: p.createdAt.toISOString(), emailedTo: (p.emailedTo as string[] | null) ?? [], url: podPdfUrl(p.id, 1), photos: p._count.photos })),
  };
};

const when = (iso: string) => new Date(iso).toLocaleString("en-AU", { timeZone: "Australia/Sydney", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

export default function PodPage() {
  const data = useLoaderData<typeof loader>();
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
                  <s-table-cell>{p.emailedTo.length ? p.emailedTo.join(", ") : "Not sent"}</s-table-cell>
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
