-- Tarjetas creadas antes de que existiera LoyaltyCard.code quedaron sin
-- código (sin tarjeta pública ni botón de WhatsApp en Clientes). Se les da
-- uno aleatorio con el mismo formato permitido por la puerta pública
-- ([A-Za-z0-9_-]).
UPDATE "loyalty_cards"
SET "code" = 'c' || replace(gen_random_uuid()::text, '-', '')
WHERE "code" IS NULL;
