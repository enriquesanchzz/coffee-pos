-- Vencimiento de los puntos canjeables (decisión del dueño, 30/12/2026):
-- cada movimiento que suma puntos vence a los loyaltyPointsValidDays días
-- (90). Solo agrega columnas: la versión anterior las ignora.
ALTER TABLE "branches" ADD COLUMN     "loyaltyPointsValidDays" INTEGER NOT NULL DEFAULT 90;

ALTER TABLE "loyalty_wallet_entries" ADD COLUMN     "expiresAt" TIMESTAMP(3);

CREATE INDEX "loyalty_wallet_entries_expiresAt_idx" ON "loyalty_wallet_entries"("expiresAt");

-- El saldo que ya existe cuenta sus 90 días desde esta publicación (nadie
-- pierde puntos de golpe).
UPDATE "loyalty_wallet_entries"
SET "expiresAt" = NOW() + INTERVAL '90 days'
WHERE "points" > 0;
