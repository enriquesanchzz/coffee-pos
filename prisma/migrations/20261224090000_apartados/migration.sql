-- CreateEnum
CREATE TYPE "OnlineOrderKind" AS ENUM ('PEDIDO', 'APARTADO');

-- AlterTable
ALTER TABLE "online_orders" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "dueAt" TIMESTAMP(3),
ADD COLUMN     "kind" "OnlineOrderKind" NOT NULL DEFAULT 'PEDIDO',
ADD COLUMN     "voucherId" TEXT;

-- CreateTable
CREATE TABLE "layaway_payments" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "note" TEXT,
    "shiftId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "cashMovementId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "layaway_payments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "layaway_payments_cashMovementId_key" ON "layaway_payments"("cashMovementId");

-- CreateIndex
CREATE INDEX "layaway_payments_orderId_idx" ON "layaway_payments"("orderId");

-- CreateIndex
CREATE INDEX "layaway_payments_method_createdAt_idx" ON "layaway_payments"("method", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "online_orders_voucherId_key" ON "online_orders"("voucherId");

-- CreateIndex
CREATE INDEX "online_orders_kind_status_idx" ON "online_orders"("kind", "status");

-- AddForeignKey
ALTER TABLE "online_orders" ADD CONSTRAINT "online_orders_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "online_orders" ADD CONSTRAINT "online_orders_voucherId_fkey" FOREIGN KEY ("voucherId") REFERENCES "vouchers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "layaway_payments" ADD CONSTRAINT "layaway_payments_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "online_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "layaway_payments" ADD CONSTRAINT "layaway_payments_shiftId_fkey" FOREIGN KEY ("shiftId") REFERENCES "shifts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "layaway_payments" ADD CONSTRAINT "layaway_payments_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "layaway_payments" ADD CONSTRAINT "layaway_payments_cashMovementId_fkey" FOREIGN KEY ("cashMovementId") REFERENCES "cash_movements"("id") ON DELETE SET NULL ON UPDATE CASCADE;

