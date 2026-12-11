-- CreateEnum
CREATE TYPE "WhatsAppMessageKind" AS ENUM ('PEDIDO_RECIBIDO', 'PEDIDO_LISTO', 'PEDIDO_EN_CAMINO', 'PEDIDO_CANCELADO', 'TARJETA', 'BIENVENIDA', 'RECORDATORIO_PET', 'RECORDATORIO_CAFE', 'CUMPLEANOS_CLIENTE', 'CUMPLEANOS_MASCOTA', 'PRUEBA');

-- CreateEnum
CREATE TYPE "WhatsAppMessageStatus" AS ENUM ('PENDIENTE', 'ENVIADO', 'ENTREGADO', 'LEIDO', 'FALLIDO');

-- AlterTable
ALTER TABLE "branches" ADD COLUMN     "whatsappPhone" TEXT;

-- CreateTable
CREATE TABLE "whatsapp_config" (
    "branchId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "phoneNumberId" TEXT,
    "businessAccountId" TEXT,
    "accessToken" TEXT,
    "appSecret" TEXT,
    "verifyToken" TEXT NOT NULL,
    "language" TEXT NOT NULL DEFAULT 'es_MX',
    "sendOrders" BOOLEAN NOT NULL DEFAULT true,
    "sendWelcome" BOOLEAN NOT NULL DEFAULT true,
    "sendReminders" BOOLEAN NOT NULL DEFAULT false,
    "sendBirthdays" BOOLEAN NOT NULL DEFAULT false,
    "dailyHour" INTEGER NOT NULL DEFAULT 11,
    "lastDailyRunKey" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "whatsapp_config_pkey" PRIMARY KEY ("branchId")
);

-- CreateTable
CREATE TABLE "whatsapp_messages" (
    "id" TEXT NOT NULL,
    "kind" "WhatsAppMessageKind" NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "customerId" TEXT,
    "onlineOrderId" TEXT,
    "template" TEXT NOT NULL,
    "params" TEXT[],
    "preview" TEXT NOT NULL,
    "status" "WhatsAppMessageStatus" NOT NULL DEFAULT 'PENDIENTE',
    "waMessageId" TEXT,
    "error" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "whatsapp_messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "whatsapp_messages_dedupeKey_key" ON "whatsapp_messages"("dedupeKey");

-- CreateIndex
CREATE UNIQUE INDEX "whatsapp_messages_waMessageId_key" ON "whatsapp_messages"("waMessageId");

-- CreateIndex
CREATE INDEX "whatsapp_messages_status_nextAttemptAt_idx" ON "whatsapp_messages"("status", "nextAttemptAt");

-- CreateIndex
CREATE INDEX "whatsapp_messages_onlineOrderId_idx" ON "whatsapp_messages"("onlineOrderId");

-- CreateIndex
CREATE INDEX "whatsapp_messages_customerId_idx" ON "whatsapp_messages"("customerId");

-- AddForeignKey
ALTER TABLE "whatsapp_messages" ADD CONSTRAINT "whatsapp_messages_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "whatsapp_messages" ADD CONSTRAINT "whatsapp_messages_onlineOrderId_fkey" FOREIGN KEY ("onlineOrderId") REFERENCES "online_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

