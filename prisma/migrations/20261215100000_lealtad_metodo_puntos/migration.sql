-- Método para ganar puntos por negocio (lib/loyalty-earn.ts):
-- POR_MONTO (1 punto por cada $X) o PORCENTAJE (el X% de la compra en puntos).
CREATE TYPE "LoyaltyEarnMethod" AS ENUM ('POR_MONTO', 'PORCENTAJE');

ALTER TABLE "branches"
  ADD COLUMN "loyaltyEarnMethodCafe" "LoyaltyEarnMethod" NOT NULL DEFAULT 'PORCENTAJE',
  ADD COLUMN "loyaltyEarnValueCafe" DECIMAL(10,2) NOT NULL DEFAULT 5,
  ADD COLUMN "loyaltyEarnMethodPetShop" "LoyaltyEarnMethod" NOT NULL DEFAULT 'PORCENTAJE',
  ADD COLUMN "loyaltyEarnValuePetShop" DECIMAL(10,2) NOT NULL DEFAULT 1;

-- "N puntos por cada $100" es exactamente "N% en puntos": se conserva lo
-- que cada sucursal ya tenía, sin cambiar cuántos puntos gana nadie.
UPDATE "branches"
SET "loyaltyEarnValueCafe" = "loyaltyPointsPer100Cafe",
    "loyaltyEarnValuePetShop" = "loyaltyPointsPer100PetShop";

ALTER TABLE "branches"
  DROP COLUMN "loyaltyPointsPer100Cafe",
  DROP COLUMN "loyaltyPointsPer100PetShop";
