-- CreateEnum
CREATE TYPE "OnlineOrderStatus" AS ENUM ('NUEVO', 'LISTO', 'ENTREGADO', 'CANCELADO');

-- CreateEnum
CREATE TYPE "OnlineOrderFulfillment" AS ENUM ('RECOGER', 'ENVIO');

-- AlterEnum
ALTER TYPE "DomicilioOrigen" ADD VALUE 'WEB';

-- AlterTable
ALTER TABLE "branches" ADD COLUMN     "onlineStoreEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "storeDeliveryArea" TEXT,
ADD COLUMN     "storeDeliveryEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "storeDeliveryFee" DECIMAL(10,2) NOT NULL DEFAULT 0,
ADD COLUMN     "storeFreeDeliveryFrom" DECIMAL(10,2),
ADD COLUMN     "storePickupEnabled" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "products" ADD COLUMN     "onlineDescription" TEXT,
ADD COLUMN     "showOnline" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "online_orders" (
    "id" TEXT NOT NULL,
    "folio" TEXT NOT NULL,
    "publicToken" TEXT NOT NULL,
    "status" "OnlineOrderStatus" NOT NULL DEFAULT 'NUEVO',
    "fulfillment" "OnlineOrderFulfillment" NOT NULL,
    "customerId" TEXT,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "address" TEXT,
    "notes" TEXT,
    "subtotal" DECIMAL(10,2) NOT NULL,
    "deliveryFee" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "saleId" TEXT,
    "cancelReason" TEXT,
    "readyAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "online_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "online_order_items" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "productVariantId" TEXT NOT NULL,
    "productName" TEXT NOT NULL,
    "variantName" TEXT NOT NULL,
    "unitPrice" DECIMAL(10,2) NOT NULL,
    "quantity" INTEGER NOT NULL,

    CONSTRAINT "online_order_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "online_orders_folio_key" ON "online_orders"("folio");

-- CreateIndex
CREATE UNIQUE INDEX "online_orders_publicToken_key" ON "online_orders"("publicToken");

-- CreateIndex
CREATE UNIQUE INDEX "online_orders_saleId_key" ON "online_orders"("saleId");

-- CreateIndex
CREATE INDEX "online_orders_status_createdAt_idx" ON "online_orders"("status", "createdAt");

-- CreateIndex
CREATE INDEX "online_order_items_orderId_idx" ON "online_order_items"("orderId");

-- CreateIndex
CREATE INDEX "online_order_items_productVariantId_idx" ON "online_order_items"("productVariantId");

-- AddForeignKey
ALTER TABLE "online_orders" ADD CONSTRAINT "online_orders_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "online_orders" ADD CONSTRAINT "online_orders_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "sales"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "online_order_items" ADD CONSTRAINT "online_order_items_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "online_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "online_order_items" ADD CONSTRAINT "online_order_items_productVariantId_fkey" FOREIGN KEY ("productVariantId") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

