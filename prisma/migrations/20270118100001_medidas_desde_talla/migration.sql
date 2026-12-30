-- Las categorías que pedían "Talla y medidas" siguen pidiendo lo mismo:
-- Talla + Medidas de ropa.
UPDATE "product_categories"
SET "traits" = array_append("traits", 'MEDIDAS'::"ProductTrait")
WHERE 'TALLA'::"ProductTrait" = ANY("traits")
  AND NOT ('MEDIDAS'::"ProductTrait" = ANY("traits"));
