-- Pago en línea de la tienda con Clip (lib/online-payments.ts): estado
-- POR_PAGAR del pedido, el pago de cada pedido y las claves de Clip (cifradas).
-- CreateEnum
CREATE TYPE "OnlinePaymentStatus" AS ENUM ('PENDIENTE', 'PAGADO', 'VENCIDO', 'REEMBOLSANDO', 'REEMBOLSADO');

-- AlterEnum
ALTER TYPE "OnlineOrderStatus" ADD VALUE 'POR_PAGAR';

-- CreateTable
CREATE TABLE "online_payments" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "status" "OnlinePaymentStatus" NOT NULL DEFAULT 'PENDIENTE',
    "amount" DECIMAL(10,2) NOT NULL,
    "clipRequestId" TEXT,
    "checkoutUrl" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "receiptNo" TEXT,
    "paidAt" TIMESTAMP(3),
    "clipRefundId" TEXT,
    "refundRequestedAt" TIMESTAMP(3),
    "refundedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "lastCheckedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "online_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clip_config" (
    "branchId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "apiKey" TEXT,
    "secretKey" TEXT,
    "lastError" TEXT,
    "lastErrorAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "clip_config_pkey" PRIMARY KEY ("branchId")
);

-- CreateIndex
CREATE UNIQUE INDEX "online_payments_orderId_key" ON "online_payments"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "online_payments_clipRequestId_key" ON "online_payments"("clipRequestId");

-- CreateIndex
CREATE INDEX "online_payments_status_createdAt_idx" ON "online_payments"("status", "createdAt");

-- CreateIndex
CREATE INDEX "online_payments_paidAt_idx" ON "online_payments"("paidAt");

-- AddForeignKey
ALTER TABLE "online_payments" ADD CONSTRAINT "online_payments_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "online_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

