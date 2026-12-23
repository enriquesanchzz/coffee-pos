-- CreateEnum
CREATE TYPE "StoreEventType" AS ENUM ('VISITA', 'VISTA_PRODUCTO', 'AGREGAR_CARRITO', 'BUSQUEDA', 'PEDIDO');

-- CreateTable
CREATE TABLE "store_events" (
    "id" TEXT NOT NULL,
    "type" "StoreEventType" NOT NULL,
    "visitorId" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "path" TEXT,
    "source" TEXT,
    "productId" TEXT,
    "query" TEXT,
    "results" INTEGER,
    "orderId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "store_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "store_events_type_createdAt_idx" ON "store_events"("type", "createdAt");

-- CreateIndex
CREATE INDEX "store_events_sessionId_idx" ON "store_events"("sessionId");

-- CreateIndex
CREATE INDEX "store_events_productId_type_idx" ON "store_events"("productId", "type");

