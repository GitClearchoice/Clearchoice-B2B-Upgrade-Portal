-- CreateTable
CREATE TABLE "Pod" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "invoiceNumber" TEXT,
    "salesOrderNumber" TEXT,
    "tradeOrderId" TEXT,
    "customerCode" TEXT,
    "customerName" TEXT,
    "deliveryName" TEXT,
    "driverName" TEXT NOT NULL,
    "note" TEXT,
    "emailedTo" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Pod_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PodPhoto" (
    "id" TEXT NOT NULL,
    "podId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "mime" TEXT NOT NULL,
    "bytes" BYTEA NOT NULL,

    CONSTRAINT "PodPhoto_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Pod_shop_createdAt_idx" ON "Pod"("shop", "createdAt");

-- CreateIndex
CREATE INDEX "Pod_tradeOrderId_idx" ON "Pod"("tradeOrderId");

-- CreateIndex
CREATE INDEX "Pod_invoiceNumber_idx" ON "Pod"("invoiceNumber");

-- CreateIndex
CREATE INDEX "Pod_salesOrderNumber_idx" ON "Pod"("salesOrderNumber");

-- CreateIndex
CREATE INDEX "PodPhoto_podId_idx" ON "PodPhoto"("podId");

-- AddForeignKey
ALTER TABLE "PodPhoto" ADD CONSTRAINT "PodPhoto_podId_fkey" FOREIGN KEY ("podId") REFERENCES "Pod"("id") ON DELETE CASCADE ON UPDATE CASCADE;
