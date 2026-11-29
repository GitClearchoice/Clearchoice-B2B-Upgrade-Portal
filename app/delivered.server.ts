// When each order was delivered: the first proof of delivery a driver sent for it (the "Delivered" status).
import prisma from "./db.server";

export async function deliveredAt(orderIds: string[]): Promise<Map<string, Date>> {
  if (!orderIds.length) return new Map();
  const rows = await prisma.pod.groupBy({ by: ["tradeOrderId"], where: { tradeOrderId: { in: orderIds } }, _min: { createdAt: true } });
  return new Map(rows.filter((r) => r.tradeOrderId && r._min.createdAt).map((r) => [r.tradeOrderId!, r._min.createdAt!]));
}
