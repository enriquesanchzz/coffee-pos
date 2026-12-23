-- Zonas de envío (Administración → Envíos). El costo y la zona de texto
-- libre de la sucursal pasan a ser la primera zona, con la variante del
-- producto de sistema "Envío a domicilio" que ya cobraba la caja.

-- CreateTable
CREATE TABLE "delivery_zones" (
    "id" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "area" TEXT,
    "fee" DECIMAL(10,2) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "variantId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "delivery_zones_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "delivery_zones_variantId_key" ON "delivery_zones"("variantId");

-- CreateIndex
CREATE UNIQUE INDEX "delivery_zones_branchId_name_key" ON "delivery_zones"("branchId", "name");

-- AddForeignKey
ALTER TABLE "delivery_zones" ADD CONSTRAINT "delivery_zones_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_zones" ADD CONSTRAINT "delivery_zones_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AlterTable
ALTER TABLE "online_orders" ADD COLUMN     "deliveryZoneId" TEXT,
ADD COLUMN     "deliveryZoneName" TEXT;

-- AddForeignKey
ALTER TABLE "online_orders" ADD CONSTRAINT "online_orders_deliveryZoneId_fkey" FOREIGN KEY ("deliveryZoneId") REFERENCES "delivery_zones"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Producto de sistema (como syncDeliveryProduct), por si nunca se creó.
INSERT INTO "product_categories" ("id", "name", "businessUnit")
SELECT 'tienda-envios', 'Envíos', 'PET_SHOP'
WHERE EXISTS (SELECT 1 FROM "branches" WHERE "id" = 'branch-principal')
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "products" ("id", "name", "categoryId", "type", "isPerishable", "showOnline", "updatedAt")
SELECT 'tienda-envio-producto', 'Envío a domicilio', 'tienda-envios', 'RECETA', false, false, CURRENT_TIMESTAMP
WHERE EXISTS (SELECT 1 FROM "product_categories" WHERE "id" = 'tienda-envios')
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "product_variants" ("id", "productId", "name", "price")
SELECT 'tienda-envio-variante', 'tienda-envio-producto', 'Local', b."storeDeliveryFee"
FROM "branches" b
WHERE b."id" = 'branch-principal' AND EXISTS (SELECT 1 FROM "products" WHERE "id" = 'tienda-envio-producto')
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "branch_products" ("id", "branchId", "productId", "isActive")
SELECT 'tienda-envio-sucursal', 'branch-principal', 'tienda-envio-producto', true
WHERE EXISTS (SELECT 1 FROM "products" WHERE "id" = 'tienda-envio-producto')
ON CONFLICT DO NOTHING;

-- La categoría del sistema no pide nada (la anterior la marcó "preparado").
UPDATE "product_categories" SET "traits" = '{}', "inheritTraits" = false WHERE "id" = 'tienda-envios';

-- Primera zona: la que había.
INSERT INTO "delivery_zones" ("id", "branchId", "name", "area", "fee", "isActive", "variantId", "updatedAt")
SELECT 'zona-envio-principal', b."id", COALESCE(NULLIF(TRIM(b."storeDeliveryArea"), ''), 'Zona local'), NULL,
       b."storeDeliveryFee", true, 'tienda-envio-variante', CURRENT_TIMESTAMP
FROM "branches" b
WHERE b."id" = 'branch-principal' AND EXISTS (SELECT 1 FROM "product_variants" WHERE "id" = 'tienda-envio-variante');

UPDATE "product_variants" v
SET "name" = z."name", "price" = z."fee", "isActive" = true
FROM "delivery_zones" z
WHERE z."variantId" = v."id";

UPDATE "products" SET "isActive" = true WHERE "id" = 'tienda-envio-producto';

-- Los pedidos con envío que ya había fueron a esa zona.
UPDATE "online_orders" o
SET "deliveryZoneId" = z."id", "deliveryZoneName" = z."name"
FROM "delivery_zones" z
WHERE o."fulfillment" = 'ENVIO' AND z."id" = 'zona-envio-principal';

-- AlterTable
ALTER TABLE "branches" DROP COLUMN "storeDeliveryArea",
DROP COLUMN "storeDeliveryFee";
