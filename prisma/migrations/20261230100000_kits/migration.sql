-- AlterTable
ALTER TABLE "products" ADD COLUMN     "isKit" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "kit_components" (
    "id" TEXT NOT NULL,
    "kitVariantId" TEXT NOT NULL,
    "componentVariantId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,

    CONSTRAINT "kit_components_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "kit_components_componentVariantId_idx" ON "kit_components"("componentVariantId");

-- CreateIndex
CREATE UNIQUE INDEX "kit_components_kitVariantId_componentVariantId_key" ON "kit_components"("kitVariantId", "componentVariantId");

-- AddForeignKey
ALTER TABLE "kit_components" ADD CONSTRAINT "kit_components_kitVariantId_fkey" FOREIGN KEY ("kitVariantId") REFERENCES "product_variants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kit_components" ADD CONSTRAINT "kit_components_componentVariantId_fkey" FOREIGN KEY ("componentVariantId") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

