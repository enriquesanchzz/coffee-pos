-- CreateEnum
CREATE TYPE "DogSize" AS ENUM ('MINI', 'CHICO', 'MEDIANO', 'GRANDE');

-- AlterTable
ALTER TABLE "branches" ADD COLUMN     "storeGiftMaxPrice" DECIMAL(10,2);

-- AlterTable
ALTER TABLE "product_categories" ADD COLUMN     "shortName" TEXT;

-- AlterTable
ALTER TABLE "products" ADD COLUMN     "dogSizes" "DogSize"[] DEFAULT ARRAY[]::"DogSize"[];

-- CreateTable
CREATE TABLE "collections" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "featured" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "collections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "collection_products" (
    "collectionId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "collection_products_pkey" PRIMARY KEY ("collectionId","productId")
);

-- CreateIndex
CREATE UNIQUE INDEX "collections_slug_key" ON "collections"("slug");

-- AddForeignKey
ALTER TABLE "collection_products" ADD CONSTRAINT "collection_products_collectionId_fkey" FOREIGN KEY ("collectionId") REFERENCES "collections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "collection_products" ADD CONSTRAINT "collection_products_productId_fkey" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Talla: los productos de una sola presentación que traen "Talla N" en la
-- descripción de la tienda pasan esa talla a la variante (filtro "Talla").
-- Solo llena tallas vacías; no toca las que ya se capturaron.
UPDATE "product_variants" v
SET "size" = substring(p."onlineDescription" from '(?i)\mtalla\s+([0-9]{1,2}|XXS|XS|S|M|L|XL|XXL)\M')
FROM "products" p
WHERE v."productId" = p."id"
  AND v."size" IS NULL
  AND p."onlineDescription" ~* '\mtalla\s+([0-9]{1,2}|XXS|XS|S|M|L|XL|XXL)\M'
  AND (SELECT count(*) FROM "product_variants" o WHERE o."productId" = p."id" AND o."isActive") = 1
  AND v."isActive";
