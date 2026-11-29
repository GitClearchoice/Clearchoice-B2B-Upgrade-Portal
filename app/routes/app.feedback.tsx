import type { ActionFunctionArgs, HeadersFunction, LoaderFunctionArgs } from "react-router";
import { Form, useActionData, useLoaderData, useNavigation } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import { FeedbackError, currentFeedbackLimits, listFeedback, updateFeedback } from "../feedback.server";
import { FEEDBACK_KINDS, FEEDBACK_STATUSES, type FeedbackKind, type FeedbackStatus } from "../../src/b2b/feedback.ts";

// Staff page: feedback from trade customers (store Feedback button and Company Management page), newest first.
// Each item gets a status (New / In progress / Done) and a staff note. Every item is also emailed to staff.

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const url = new URL(request.url);
  const status = url.searchParams.get("status") ?? "open";
  const { rows, counts } = await listFeedback(session.shop, status === "open" || status === "all" ? null : status);
  const shown = status === "open" ? rows.filter((r) => r.status !== "done") : rows;
  return {
    limits: currentFeedbackLimits(),
    status,
    highlight: url.searchParams.get("id"),
    counts,
    rows: shown.map((r) => ({ ...r, createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString() })),
  };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const form = await request.formData();
  try {
    await updateFeedback(session.shop, String(form.get("id") ?? ""), String(form.get("status") ?? ""), String(form.get("note") ?? ""));
    return { ok: true as const, id: String(form.get("id")) };
  } catch (e) {
    if (e instanceof FeedbackError) return { error: e.message };
    throw e;
  }
};

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-AU", { timeZone: "Australia/Sydney", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
const lim = (n: number) => (n ? String(n) : "no limit");
const tone = (s: string) => (s === "new" ? "critical" : s === "in_progress" ? "warning" : "success");

export default function FeedbackPage() {
  const data = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const nav = useNavigation();
  const total = Object.values(data.counts).reduce((a, b) => a + b, 0);
  const open = (data.counts.new ?? 0) + (data.counts.in_progress ?? 0);
  const filters: [string, string][] = [
    ["open", `Open (${open})`],
    ["new", `New (${data.counts.new ?? 0})`],
    ["in_progress", `In progress (${data.counts.in_progress ?? 0})`],
    ["done", `Done (${data.counts.done ?? 0})`],
    ["all", `All (${total})`],
  ];
  return (
    <s-page heading="Customer feedback">
      <s-section>
        <s-paragraph>
          Feedback from trade customers, sent with the Feedback button in the store or from the Company Management page. Each one is also
          emailed to the staff address; reply to that email to answer the customer.
        </s-paragraph>
        <s-paragraph>
          <s-text color="subdued">
            Protection limits (last 24 hours): {lim(data.limits.perPerson)} per person, {lim(data.limits.perCompany)} per company,{" "}
            {lim(data.limits.perStore)} for the whole store, and {data.limits.gapSeconds ? `${data.limits.gapSeconds} seconds` : "no wait"} between one
            person's messages. Change them in Render with FEEDBACK_LIMIT_PER_PERSON, FEEDBACK_LIMIT_PER_COMPANY, FEEDBACK_LIMIT_PER_DAY and
            FEEDBACK_MIN_SECONDS_BETWEEN (0 = no limit). If the store limit is reached, staff get one email that day.
          </s-text>
        </s-paragraph>
        <s-stack direction="inline" gap="base">
          {filters.map(([k, label]) =>
            k === data.status ? <s-text key={k} type="strong">{label}</s-text> : <s-link key={k} href={`/app/feedback?status=${k}`}>{label}</s-link>,
          )}
        </s-stack>
        {result && "error" in result && <s-banner tone="critical">{result.error}</s-banner>}
      </s-section>
      {!data.rows.length && (
        <s-section>
          <s-paragraph>Nothing here.</s-paragraph>
        </s-section>
      )}
      {data.rows.map((f) => (
        <s-section key={f.id} heading={`${FEEDBACK_KINDS[f.kind as FeedbackKind] ?? f.kind} · ${f.companyName ?? f.customerName}`}>
          <s-stack direction="block" gap="base">
            <s-stack direction="inline" gap="base" alignItems="center">
              <s-badge tone={tone(f.status)}>{FEEDBACK_STATUSES[f.status as FeedbackStatus] ?? f.status}</s-badge>
              <s-text color="subdued">{when(f.createdAt)}</s-text>
              {data.highlight === f.id && <s-badge tone="info">From the email</s-badge>}
            </s-stack>
            <s-box padding="base" background="subdued" borderRadius="base">
              <div style={{ whiteSpace: "pre-wrap" }}>{f.message}</div>
            </s-box>
            <s-paragraph>
              <s-text type="strong">{f.customerName}</s-text>
              {f.customerEmail ? <> · <s-link href={`mailto:${f.customerEmail}`}>{f.customerEmail}</s-link></> : null}
              {f.siteName ? ` · Site: ${f.siteName}` : ""}
              {` · ${f.source === "store" ? "Store" : "Customer account"}`}
            </s-paragraph>
            {f.pageUrl && (
              <s-paragraph>
                Page: {/^https?:/.test(f.pageUrl) ? <s-link href={f.pageUrl} target="_blank">{f.pageUrl}</s-link> : f.pageUrl}
              </s-paragraph>
            )}
            <Form method="post">
              <input type="hidden" name="id" value={f.id} />
              <s-stack direction="block" gap="base">
                <s-select label="Status" name="status" value={f.status}>
                  {Object.entries(FEEDBACK_STATUSES).map(([k, label]) => (
                    <s-option key={k} value={k}>{label}</s-option>
                  ))}
                </s-select>
                <s-text-area label="Staff note (what we did, who's on it)" name="note" value={f.staffNote ?? ""} rows={2} />
                <s-stack direction="inline" gap="base" alignItems="center">
                  <s-button type="submit" variant="primary" loading={nav.state !== "idle" && nav.formData?.get("id") === f.id}>Save</s-button>
                  {result && "ok" in result && result.id === f.id && <s-text color="subdued">Saved</s-text>}
                </s-stack>
              </s-stack>
            </Form>
          </s-stack>
        </s-section>
      ))}
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => boundary.headers(headersArgs);
