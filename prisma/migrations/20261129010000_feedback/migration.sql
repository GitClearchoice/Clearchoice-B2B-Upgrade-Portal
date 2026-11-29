-- CreateTable
CREATE TABLE "Feedback" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "pageUrl" TEXT,
    "source" TEXT NOT NULL,
    "customerName" TEXT NOT NULL,
    "customerEmail" TEXT,
    "companyId" TEXT,
    "companyName" TEXT,
    "siteName" TEXT,
    "status" TEXT NOT NULL DEFAULT 'new',
    "staffNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Feedback_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Feedback_shop_status_createdAt_idx" ON "Feedback"("shop", "status", "createdAt");

-- CreateIndex
CREATE INDEX "Feedback_shop_customerEmail_createdAt_idx" ON "Feedback"("shop", "customerEmail", "createdAt");
