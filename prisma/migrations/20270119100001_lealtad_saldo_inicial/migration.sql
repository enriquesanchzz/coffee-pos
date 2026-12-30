-- Lealtad con saldo canjeable (pedido del dueño, 2026-12-30).
--
-- 1) Regla nueva en los dos negocios: 1 punto por cada $50 cobrados.
UPDATE "branches"
SET "loyaltyEarnMethodCafe" = 'POR_MONTO', "loyaltyEarnValueCafe" = 50,
    "loyaltyEarnMethodPetShop" = 'POR_MONTO', "loyaltyEarnValuePetShop" = 50;

-- 2) Saldo canjeable inicial: lo que cada cliente habría ganado con esa
--    regla en sus compras cobradas. Por venta y negocio: su parte de lo
--    cobrado (en proporción a sus líneas), menos lo devuelto, entre $50
--    hacia abajo. El progreso de nivel (points, lifetimePoints) no cambia.
--    Solo corre una vez: si ya hay movimientos RECALCULO no hace nada.
WITH unit_lines AS (
  SELECT si."saleId",
         COALESCE(pc."businessUnit", 'CAFE') AS unit,
         SUM(si."lineTotal") AS gross
  FROM "sale_items" si
  LEFT JOIN "product_variants" pv ON pv."id" = si."productVariantId"
  LEFT JOIN "products" p ON p."id" = pv."productId"
  LEFT JOIN "product_categories" pc ON pc."id" = p."categoryId"
  GROUP BY si."saleId", COALESCE(pc."businessUnit", 'CAFE')
),
sale_totals AS (
  SELECT s."id", s."customerId",
         GREATEST(s."total" - COALESCE((SELECT SUM(r."refundAmount") FROM "sale_returns" r WHERE r."saleId" = s."id"), 0), 0) AS paid,
         (SELECT SUM(u.gross) FROM unit_lines u WHERE u."saleId" = s."id") AS gross
  FROM "sales" s
  WHERE s."status" = 'COMPLETADA' AND s."customerId" IS NOT NULL
),
earned AS (
  SELECT c."id" AS "customerId",
         u.unit::text::"LoyaltyProgram" AS program,
         SUM(FLOOR(u.gross * t.paid / t.gross / 50))::int AS points
  FROM sale_totals t
  JOIN unit_lines u ON u."saleId" = t."id"
  -- Un cliente fusionado ya pasó sus ventas al que se conservó.
  JOIN "customers" c ON c."id" = t."customerId"
  WHERE t.gross > 0
  GROUP BY c."id", u.unit
  HAVING SUM(FLOOR(u.gross * t.paid / t.gross / 50)) > 0
),
fresh AS (
  SELECT * FROM earned
  WHERE NOT EXISTS (SELECT 1 FROM "loyalty_wallet_entries" w WHERE w."reason" = 'RECALCULO')
),
entries AS (
  INSERT INTO "loyalty_wallet_entries" ("id", "customerId", "program", "points", "reason", "note")
  SELECT gen_random_uuid()::text, "customerId", program, points, 'RECALCULO', 'Saldo inicial: 1 punto por cada $50 de compras anteriores'
  FROM fresh
  RETURNING "customerId", "program", "points"
)
INSERT INTO "loyalty_balances" ("id", "customerId", "program", "points", "lifetimePoints", "cycle", "available", "updatedAt")
SELECT gen_random_uuid()::text, "customerId", "program", 0, 0, 0, "points", CURRENT_TIMESTAMP
FROM entries
ON CONFLICT ("customerId", "program") DO UPDATE
SET "available" = "loyalty_balances"."available" + EXCLUDED."available", "updatedAt" = CURRENT_TIMESTAMP;
