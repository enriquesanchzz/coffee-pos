-- Tienda en línea: foto de categoría, "Se llevan bien" a mano, puntos de
-- entrega y horarios por zona, y fotos sin fondo. Solo agrega: la versión
-- anterior sigue funcionando.
ALTER TABLE "product_categories" ADD COLUMN "imageUrl" TEXT;
ALTER TABLE "products" ADD COLUMN "complementIds" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "delivery_zones" ADD COLUMN "homeDelivery" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "deliveryPoints" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "timeSlots" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "online_orders" ADD COLUMN "deliveryTime" TEXT,
ADD COLUMN "deliveryPoint" TEXT;
CREATE TABLE "photo_cutouts" (
    "url" TEXT NOT NULL,
    "cutoutUrl" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "photo_cutouts_pkey" PRIMARY KEY ("url")
);
