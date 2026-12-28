-- AlterTable
ALTER TABLE "products" ADD COLUMN     "variantProperties" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "product_variants" ADD COLUMN     "propertyValues" TEXT[] DEFAULT ARRAY[]::TEXT[];


-- Productos que ya usan talla y/o color en sus variantes: esas pasan a ser
-- sus propiedades (Talla primero, luego Color) y cada variante guarda sus
-- valores en el mismo orden.
WITH uses AS (
  SELECT "productId",
         bool_or(NULLIF(btrim("size"), '') IS NOT NULL) AS has_size,
         bool_or(NULLIF(btrim("color"), '') IS NOT NULL) AS has_color
  FROM "product_variants"
  GROUP BY "productId"
)
UPDATE "products" p
SET "variantProperties" = (CASE WHEN u.has_size THEN ARRAY['Talla'] ELSE ARRAY[]::TEXT[] END)
                       || (CASE WHEN u.has_color THEN ARRAY['Color'] ELSE ARRAY[]::TEXT[] END)
FROM uses u
WHERE u."productId" = p."id" AND (u.has_size OR u.has_color);

UPDATE "product_variants" v
SET "propertyValues" = (CASE WHEN 'Talla' = ANY(p."variantProperties") THEN ARRAY[COALESCE(btrim(v."size"), '')] ELSE ARRAY[]::TEXT[] END)
                    || (CASE WHEN 'Color' = ANY(p."variantProperties") THEN ARRAY[COALESCE(btrim(v."color"), '')] ELSE ARRAY[]::TEXT[] END)
FROM "products" p
WHERE p."id" = v."productId" AND cardinality(p."variantProperties") > 0;
