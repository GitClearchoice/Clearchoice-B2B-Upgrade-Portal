-- AlterTable
ALTER TABLE "TradeOrder" ADD COLUMN "unleashedStatus" TEXT,
ADD COLUMN "unleashedStatusAt" TIMESTAMP(3),
ADD COLUMN "statusCheckedAt" TIMESTAMP(3),
ADD COLUMN "statusNotified" TEXT;
