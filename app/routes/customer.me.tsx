import type { LoaderFunctionArgs } from "react-router";
import { customerContext, handleCustomer, json } from "../customer-auth.server";

// GET: { trade, isAdmin } for the logged-in customer. Used by the Orders page block that sends
// head-office admins (all sites or some) on to Company Management after they log in.
export const loader = ({ request }: LoaderFunctionArgs) =>
  handleCustomer(request, "me", async () => {
    const c = await customerContext(request);
    return c.cors(json({ trade: !!c.buyer, isAdmin: c.isAdmin }));
  });
