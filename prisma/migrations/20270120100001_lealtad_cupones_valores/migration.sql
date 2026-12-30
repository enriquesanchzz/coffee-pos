-- Valores del nuevo programa de lealtad (se pueden cambiar después en
-- Administración → Clientes → Lealtad). No toca cupones ya entregados ni
-- puntos de nadie.

-- Bienvenida: $20, compra mínima $400, vence a los 30 días. Cumpleaños: 5%
-- con tope de $30 (cliente, Cafetería) y $50 (mascota, Pet Shop), 30 días de
-- vigencia y la fecha registrada al menos 15 días antes. Cada nivel se
-- desbloquea una sola vez (sin reinicio al llegar al último).
UPDATE "branches" SET
  "welcomeCouponAmount" = 20,
  "welcomeCouponMinPurchase" = 400,
  "welcomeCouponValidDays" = 30,
  "birthdayCustomerPercent" = 5,
  "birthdayPetPercent" = 5,
  "birthdayCustomerMaxDiscount" = 30,
  "birthdayPetMaxDiscount" = 50,
  "birthdayCouponValidDays" = 30,
  "birthdayLeadDays" = 15,
  "loyaltyResetAtTopLevel" = false;

-- Niveles de Pet Shop con cupón de importe fijo (30 días). El cupón en pesos
-- se guarda como CUPON_PORCENTAJE sin % + rewardAmount (la versión anterior
-- no entrega nada en vez de fallar). Solo se premia el nivel que una compra
-- cruza, así que subir o bajar umbrales no entrega cupones de golpe.
INSERT INTO "loyalty_tiers" ("id", "program", "name", "pointsRequired", "minLifetimeStamps", "benefits", "rewardType", "rewardPercent", "rewardAmount", "rewardVariantId", "rewardValidDays")
SELECT * FROM (VALUES
  (gen_random_uuid()::text, 'PET_SHOP'::"LoyaltyProgram", 'Cachorro', 0, 0, '¡Bienvenido a la manada! Ya estás acumulando puntos en cada compra.', 'NINGUNA'::"LoyaltyRewardType", NULL::integer, NULL::decimal(10,2), NULL::text, NULL::integer),
  (gen_random_uuid()::text, 'PET_SHOP', 'Lobezno', 100, 0, '¡Subiste a Lobezno! Tienes un cupón de $20 para tu siguiente compra.', 'CUPON_PORCENTAJE', NULL, 20, NULL, 30),
  (gen_random_uuid()::text, 'PET_SHOP', 'Rastreador', 300, 0, '¡Ya eres Rastreador! Tienes un cupón de $30 para tu siguiente compra.', 'CUPON_PORCENTAJE', NULL, 30, NULL, 30),
  (gen_random_uuid()::text, 'PET_SHOP', 'Cazador', 600, 0, '¡Nivel Cazador desbloqueado! Tienes un cupón de $50 para consentir a tu peludo.', 'CUPON_PORCENTAJE', NULL, 50, NULL, 30),
  (gen_random_uuid()::text, 'PET_SHOP', 'Alfa', 1000, 0, '¡Eres Alfa de la manada! Tienes un cupón de $75 para tu siguiente compra.', 'CUPON_PORCENTAJE', NULL, 75, NULL, 30)
) AS v("id", "program", "name", "pointsRequired", "minLifetimeStamps", "benefits", "rewardType", "rewardPercent", "rewardAmount", "rewardVariantId", "rewardValidDays")
-- Solo en una instalación que ya usa niveles de Pet Shop (una base nueva,
-- como la de pruebas, se queda sin niveles).
WHERE EXISTS (SELECT 1 FROM "loyalty_tiers" WHERE "program" = 'PET_SHOP')
ON CONFLICT ("program", "name") DO UPDATE SET
  "pointsRequired" = EXCLUDED."pointsRequired",
  "benefits" = EXCLUDED."benefits",
  "rewardType" = EXCLUDED."rewardType",
  "rewardPercent" = NULL,
  "rewardAmount" = EXCLUDED."rewardAmount",
  "rewardVariantId" = NULL,
  "rewardValidDays" = EXCLUDED."rewardValidDays";

-- Los niveles ya no dan descuento permanente en Pet Shop.
UPDATE "discount_codes" SET "isActive" = false
WHERE "loyaltyProgram" = 'PET_SHOP' AND "isReusable" = true AND "isActive" = true;
