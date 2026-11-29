import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { customerContext, handleCustomer, json } from "../customer-auth.server";
import { FeedbackError, createFeedback } from "../feedback.server";

// POST { kind, message, pageUrl } from the Company Management page's "Send feedback". Saved and emailed to staff.
export const loader = ({ request }: LoaderFunctionArgs) => handleCustomer(request, "feedback", async () => json({ error: "POST only" }, 405));
export const action = ({ request }: ActionFunctionArgs) =>
  handleCustomer(request, "feedback", async () => {
    const c = await customerContext(request);
    if (!c.buyer) return c.cors(json({ error: "Feedback here is for trade accounts. Please contact us instead." }, 403));
    let body: unknown;
    try { body = await request.json(); } catch { return c.cors(json({ error: "Bad request" }, 400)); }
    try {
      await createFeedback(c.shop, c.buyer, body, "account");
      return c.cors(json({ ok: true, message: "Thanks for your feedback. Our team will look at it and get back to you if needed." }));
    } catch (e) {
      if (e instanceof FeedbackError) return c.cors(json({ error: e.message }, 400));
      throw e;
    }
  });
