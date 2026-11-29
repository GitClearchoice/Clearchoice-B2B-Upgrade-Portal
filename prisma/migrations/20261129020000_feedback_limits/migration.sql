-- AlterTable
ALTER TABLE "Feedback" ADD COLUMN "customerId" TEXT;

-- CreateIndex
CREATE INDEX "Feedback_shop_customerId_createdAt_idx" ON "Feedback"("shop", "customerId", "createdAt");

-- CreateIndex
CREATE INDEX "Feedback_shop_companyId_createdAt_idx" ON "Feedback"("shop", "companyId", "createdAt");

-- CreateIndex
CREATE INDEX "Feedback_shop_createdAt_idx" ON "Feedback"("shop", "createdAt");
