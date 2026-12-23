-- CreateEnum
CREATE TYPE "ProductTrait" AS ENUM ('PREPARADO', 'TALLA', 'COLOR', 'COMESTIBLE', 'MORDIDA', 'TAMANO_PERRO', 'CONDICION');

-- AlterTable
ALTER TABLE "product_categories" ADD COLUMN     "inheritTraits" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "traits" "ProductTrait"[] DEFAULT ARRAY[]::"ProductTrait"[];


-- Valores iniciales: las bebidas (y el envío, que se cobra como servicio) se
-- preparan con receta; en Pet Shop cada categoría raíz pide lo suyo. Las
-- subcategorías heredan (inheritTraits = true). Se ajustan en Productos →
-- Editar categoría.
UPDATE "product_categories" c SET "traits" = ARRAY['PREPARADO']::"ProductTrait"[]
WHERE c."parentId" IS NULL AND EXISTS (
  SELECT 1 FROM "products" p
  JOIN "product_categories" pc ON pc."id" = p."categoryId"
  WHERE (pc."id" = c."id" OR pc."parentId" = c."id") AND p."type" = 'RECETA'
);
UPDATE "product_categories" SET "traits" = ARRAY['TALLA','COLOR','CONDICION']::"ProductTrait"[]
WHERE "parentId" IS NULL AND "businessUnit" = 'PET_SHOP' AND "name" ILIKE '%ropa%';
UPDATE "product_categories" SET "traits" = ARRAY['COLOR','MORDIDA','TAMANO_PERRO']::"ProductTrait"[]
WHERE "parentId" IS NULL AND "businessUnit" = 'PET_SHOP' AND "name" ILIKE '%juguete%';
UPDATE "product_categories" SET "traits" = ARRAY['TALLA','COLOR','TAMANO_PERRO']::"ProductTrait"[]
WHERE "parentId" IS NULL AND "businessUnit" = 'PET_SHOP' AND ("name" ILIKE '%accesorio%' OR "name" ILIKE '%paseo%');
UPDATE "product_categories" SET "traits" = ARRAY['COLOR','TAMANO_PERRO']::"ProductTrait"[]
WHERE "parentId" IS NULL AND "businessUnit" = 'PET_SHOP' AND "name" ILIKE '%transporte%';
UPDATE "product_categories" SET "traits" = ARRAY['COMESTIBLE','TAMANO_PERRO']::"ProductTrait"[]
WHERE "parentId" IS NULL AND "businessUnit" = 'PET_SHOP' AND ("name" ILIKE '%snack%' OR "name" ILIKE '%premio%' OR "name" ILIKE '%alimento%');
