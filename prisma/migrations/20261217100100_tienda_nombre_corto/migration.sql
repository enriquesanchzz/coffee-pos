-- La etiqueta "Segunda mano" de las tarjetas salía de una regla en el
-- código (lib/store-look.ts categoryBadge). Ahora es el nombre corto de la
-- categoría: se conserva lo que ya se veía, editable en Productos.
UPDATE "product_categories" SET "shortName" = 'Segunda mano'
WHERE "shortName" IS NULL AND "parentId" IS NULL AND "name" ~* 'segunda\s+mano';
