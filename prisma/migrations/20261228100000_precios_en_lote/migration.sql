-- CreateTable
CREATE TABLE "price_change_batches" (
    "id" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revertedAt" TIMESTAMP(3),
    "revertedById" TEXT,

    CONSTRAINT "price_change_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "price_change_items" (
    "id" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "variantId" TEXT NOT NULL,
    "oldPrice" DECIMAL(10,2) NOT NULL,
    "newPrice" DECIMAL(10,2) NOT NULL,

    CONSTRAINT "price_change_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "price_change_batches_createdAt_idx" ON "price_change_batches"("createdAt");

-- CreateIndex
CREATE INDEX "price_change_items_batchId_idx" ON "price_change_items"("batchId");

-- CreateIndex
CREATE INDEX "price_change_items_variantId_idx" ON "price_change_items"("variantId");

-- AddForeignKey
ALTER TABLE "price_change_batches" ADD CONSTRAINT "price_change_batches_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "price_change_batches" ADD CONSTRAINT "price_change_batches_revertedById_fkey" FOREIGN KEY ("revertedById") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "price_change_items" ADD CONSTRAINT "price_change_items_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "price_change_batches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "price_change_items" ADD CONSTRAINT "price_change_items_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "product_variants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

