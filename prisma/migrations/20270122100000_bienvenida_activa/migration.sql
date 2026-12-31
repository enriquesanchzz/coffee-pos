-- Cupón de bienvenida activo desde que se valida al cliente (decisión del
-- dueño, 30/12/2026). Los que esperaban la primera compra de un cliente ya
-- validado (alta en caja, importado o registro en línea con teléfono
-- confirmado) se activan hoy y su vigencia empieza hoy. Los del registro en
-- línea sin confirmar siguen esperando a que caja confirme el teléfono.
-- Solo datos: la versión anterior de la app los lee igual.
UPDATE "discount_codes" AS d SET
  "isActive" = true,
  "awaitsFirstSale" = false,
  "expiresAt" = CASE
    WHEN b."welcomeCouponValidDays" IS NULL THEN NULL
    ELSE NOW() + make_interval(days => b."welcomeCouponValidDays")
  END
FROM "customers" AS c, "branches" AS b
WHERE d."customerId" = c."id"
  AND b."id" = 'branch-principal'
  AND d."code" LIKE 'BIENVENIDA-%'
  AND d."awaitsFirstSale" = true
  AND d."isActive" = false
  AND d."usedAt" IS NULL
  AND (c."source" <> 'WEB' OR c."webConfirmedAt" IS NOT NULL);
