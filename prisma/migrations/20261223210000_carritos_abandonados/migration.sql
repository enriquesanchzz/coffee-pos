-- AlterEnum
ALTER TYPE "WhatsAppMessageKind" ADD VALUE 'CARRITO_PENDIENTE';

-- AlterTable
ALTER TABLE "whatsapp_config" ADD COLUMN     "sendAbandonedCarts" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "saved_carts" (
    "id" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "customerId" TEXT,
    "lines" JSONB NOT NULL,
    "subtotal" DECIMAL(10,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "orderedAt" TIMESTAMP(3),
    "remindedAt" TIMESTAMP(3),
    "remindedHow" TEXT,
    "remindedById" TEXT,
    "dismissedAt" TIMESTAMP(3),

    CONSTRAINT "saved_carts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "saved_carts_token_key" ON "saved_carts"("token");

-- CreateIndex
CREATE INDEX "saved_carts_phone_orderedAt_idx" ON "saved_carts"("phone", "orderedAt");

-- CreateIndex
CREATE INDEX "saved_carts_updatedAt_idx" ON "saved_carts"("updatedAt");

-- AddForeignKey
ALTER TABLE "saved_carts" ADD CONSTRAINT "saved_carts_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

