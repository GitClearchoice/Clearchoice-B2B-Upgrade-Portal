import type { LoaderFunctionArgs } from "react-router";
import prisma from "../db.server";
import { podPdf } from "../pod-pdf.server";
import { verifyPodLink } from "../../src/pod/pod.ts";

// GET /pod/file/<id>?exp=&sig= : the proof of delivery PDF (signed link from the email or the account page).
export const loader = async ({ params, request }: LoaderFunctionArgs) => {
  const q = new URL(request.url).searchParams;
  const id = params.id ?? "";
  if (!verifyPodLink(process.env.SHOPIFY_API_SECRET ?? "", id, Number(q.get("exp")), q.get("sig") ?? "")) {
    return new Response("This proof of delivery link has expired. Open it again from My orders on the Clearchoice trade portal, or ask Clearchoice for a copy.", { status: 403, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
  const pod = await prisma.pod.findUnique({ where: { id }, select: { invoiceNumber: true, salesOrderNumber: true } });
  if (!pod) return new Response("Not found", { status: 404 });
  const pdf = await podPdf(id);
  const name = `POD-${pod.invoiceNumber ?? pod.salesOrderNumber ?? id}.pdf`;
  return new Response(new Uint8Array(pdf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${name}"`, "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" },
  });
};
