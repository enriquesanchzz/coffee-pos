-- AlterEnum
ALTER TYPE "WhatsAppMessageKind" ADD VALUE 'AVISO_EXISTENCIA';

-- AlterTable
ALTER TABLE "whatsapp_config" ADD COLUMN     "sendStockAlerts" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "stock_alerts" (
    "id" TEXT NOT NULL,
    "productVariantId" TEXT NOT NULL,
    "customerId" TEXT,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "consentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notifiedAt" TIMESTAMP(3),
    "notifiedHow" TEXT,
    "notifiedById" TEXT,
    "cancelledAt" TIMESTAMP(3),

    CONSTRAINT "stock_alerts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "stock_alerts_productVariantId_notifiedAt_idx" ON "stock_alerts"("productVariantId", "notifiedAt");

-- CreateIndex
CREATE INDEX "stock_alerts_phone_idx" ON "stock_alerts"("phone");

-- AddForeignKey
ALTER TABLE "stock_alerts" ADD CONSTRAINT "stock_alerts_productVariantId_fkey" FOREIGN KEY ("productVariantId") REFERENCES "product_variants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_alerts" ADD CONSTRAINT "stock_alerts_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

