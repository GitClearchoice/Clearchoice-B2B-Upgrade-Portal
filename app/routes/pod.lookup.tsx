import type { LoaderFunctionArgs } from "react-router";
import { isDriver, jsonReply } from "../pod-driver.server";
import { PodError, lookupDocket } from "../pod.server";
import { UnleashedError } from "../../src/unleashed/client.ts";

// GET /pod/lookup?n=<number>&kind=invoice|order (signed-in drivers): who the delivery is for, so the
// driver can check it's the right one before taking photos.
export const loader = async ({ request }: LoaderFunctionArgs) => {
  if (!isDriver(request)) return jsonReply({ error: "Please sign in again", signIn: true }, 401);
  try {
    const q = new URL(request.url).searchParams;
    const d = await lookupDocket(q.get("n"), q.get("kind") === "order" ? "order" : "invoice");
    return jsonReply({
      invoiceNumber: d.invoiceNumber,
      invoiceStatus: d.invoiceStatus,
      salesOrderNumber: d.salesOrderNumber,
      customerName: d.customerName,
      deliveryName: d.deliveryName,
      portal: !!d.tradeOrder,
      previous: d.previous,
    });
  } catch (e) {
    if (e instanceof PodError) return jsonReply({ error: e.message }, 400);
    console.error(`[pod] lookup: ${(e as Error).message}`);
    const msg = e instanceof UnleashedError ? "Unleashed didn't answer. Please try again in a minute." : "Sorry, something went wrong. Please try again.";
    return jsonReply({ error: msg }, 502);
  }
};
