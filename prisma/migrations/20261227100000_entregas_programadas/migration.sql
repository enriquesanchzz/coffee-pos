-- AlterTable
ALTER TABLE "branches" ADD COLUMN     "storeDeliveryCutoff" TEXT DEFAULT '12:00';

-- AlterTable
ALTER TABLE "delivery_zones" ADD COLUMN     "deliveryDays" INTEGER[] DEFAULT ARRAY[]::INTEGER[];

-- AlterTable
ALTER TABLE "online_orders" ADD COLUMN     "deliveryAttempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "deliveryDate" TEXT,
ADD COLUMN     "deliveryFailReason" TEXT,
ADD COLUMN     "deliveryFailedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "online_orders_deliveryDate_idx" ON "online_orders"("deliveryDate");

