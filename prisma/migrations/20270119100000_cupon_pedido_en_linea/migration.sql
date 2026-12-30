-- Cupones en los pedidos de la tienda en línea y activación del cupón de
-- bienvenida con la primera compra. Solo agrega columnas: la versión anterior
-- de la app sigue funcionando con ellas.

-- Cupón apartado por el pedido y lo que se le descontó al pedir.
ALTER TABLE "online_orders" ADD COLUMN "discountCodeId" TEXT;
ALTER TABLE "online_orders" ADD COLUMN "discountTotal" DECIMAL(10,2) NOT NULL DEFAULT 0;
CREATE INDEX "online_orders_discountCodeId_idx" ON "online_orders"("discountCodeId");
ALTER TABLE "online_orders" ADD CONSTRAINT "online_orders_discountCodeId_fkey"
  FOREIGN KEY ("discountCodeId") REFERENCES "discount_codes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Cupón de bienvenida que espera la primera compra, y la venta que lo activó.
ALTER TABLE "discount_codes" ADD COLUMN "awaitsFirstSale" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "discount_codes" ADD COLUMN "activatedBySaleId" TEXT;
CREATE INDEX "discount_codes_activatedBySaleId_idx" ON "discount_codes"("activatedBySaleId");
ALTER TABLE "discount_codes" ADD CONSTRAINT "discount_codes_activatedBySaleId_fkey"
  FOREIGN KEY ("activatedBySaleId") REFERENCES "sales"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Registros en línea que esperaban confirmar su teléfono en caja: ahora
-- esperan su compra. Los cupones ya activos no cambian.
UPDATE "discount_codes" d
SET "awaitsFirstSale" = true
FROM "customers" c
WHERE c."id" = d."customerId"
  AND d."code" LIKE 'BIENVENIDA-%'
  AND d."isActive" = false
  AND d."usedAt" IS NULL
  AND c."source" = 'WEB'
  AND c."webConfirmedAt" IS NULL;
