-- AlterTable
ALTER TABLE "product_variants" ADD COLUMN     "barcode" TEXT,
ADD COLUMN     "stockItemId" TEXT;

-- AlterTable
ALTER TABLE "products" ADD COLUMN     "tracksExpiration" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE UNIQUE INDEX "product_variants_barcode_key" ON "product_variants"("barcode");

-- CreateIndex
CREATE UNIQUE INDEX "product_variants_stockItemId_key" ON "product_variants"("stockItemId");

-- AddForeignKey
ALTER TABLE "product_variants" ADD CONSTRAINT "product_variants_stockItemId_fkey" FOREIGN KEY ("stockItemId") REFERENCES "ingredients"("id") ON DELETE SET NULL ON UPDATE CASCADE;

