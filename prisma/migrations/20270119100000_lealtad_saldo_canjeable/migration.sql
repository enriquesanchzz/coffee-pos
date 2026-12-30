-- CreateEnum
CREATE TYPE "LoyaltyWalletReason" AS ENUM ('GANADO', 'CANJE', 'CANCELACION', 'DEVOLUCION', 'RECALCULO', 'AJUSTE');

-- AlterTable
ALTER TABLE "branches" ADD COLUMN     "loyaltyPointValue" DECIMAL(10,2) NOT NULL DEFAULT 1,
ADD COLUMN     "loyaltyRedeemEnabledCafe" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "loyaltyRedeemEnabledPetShop" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "loyaltyRedeemMaxCafe" DECIMAL(10,2) NOT NULL DEFAULT 100,
ADD COLUMN     "loyaltyRedeemMaxPetShop" DECIMAL(10,2) NOT NULL DEFAULT 100,
ADD COLUMN     "loyaltyRedeemMinCafe" DECIMAL(10,2) NOT NULL DEFAULT 200,
ADD COLUMN     "loyaltyRedeemMinPetShop" DECIMAL(10,2) NOT NULL DEFAULT 200,
ADD COLUMN     "loyaltyRedeemPercentCafe" INTEGER NOT NULL DEFAULT 5,
ADD COLUMN     "loyaltyRedeemPercentPetShop" INTEGER NOT NULL DEFAULT 5;

-- AlterTable
ALTER TABLE "product_categories" ADD COLUMN     "loyaltyEarnPercent" INTEGER;

-- AlterTable
ALTER TABLE "products" ADD COLUMN     "loyaltyEarnPercent" INTEGER;

-- AlterTable
ALTER TABLE "loyalty_balances" ADD COLUMN     "available" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "sales" ADD COLUMN     "pointsDiscount" DECIMAL(10,2) NOT NULL DEFAULT 0,
ADD COLUMN     "pointsRedeemed" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "loyalty_wallet_entries" (
    "id" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "program" "LoyaltyProgram" NOT NULL,
    "points" INTEGER NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "reason" "LoyaltyWalletReason" NOT NULL,
    "saleId" TEXT,
    "note" TEXT,
    "employeeId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "loyalty_wallet_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "loyalty_wallet_entries_customerId_createdAt_idx" ON "loyalty_wallet_entries"("customerId", "createdAt");

-- CreateIndex
CREATE INDEX "loyalty_wallet_entries_saleId_idx" ON "loyalty_wallet_entries"("saleId");

-- CreateIndex
CREATE INDEX "loyalty_wallet_entries_createdAt_idx" ON "loyalty_wallet_entries"("createdAt");

-- AddForeignKey
ALTER TABLE "loyalty_wallet_entries" ADD CONSTRAINT "loyalty_wallet_entries_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "loyalty_wallet_entries" ADD CONSTRAINT "loyalty_wallet_entries_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "sales"("id") ON DELETE SET NULL ON UPDATE CASCADE;

