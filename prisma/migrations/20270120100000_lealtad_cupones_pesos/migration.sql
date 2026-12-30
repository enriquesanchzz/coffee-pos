-- Cupones en pesos: bienvenida de monto fijo con compra mínima, tope del
-- cupón de cumpleaños, recompensa de nivel en pesos, y compra mínima / tope
-- por cupón. Solo agrega columnas: la versión anterior las ignora.

-- AlterTable
ALTER TABLE "branches" ADD COLUMN     "birthdayCustomerMaxDiscount" DECIMAL(10,2),
ADD COLUMN     "birthdayPetMaxDiscount" DECIMAL(10,2),
ADD COLUMN     "welcomeCouponAmount" DECIMAL(10,2) NOT NULL DEFAULT 0,
ADD COLUMN     "welcomeCouponMinPurchase" DECIMAL(10,2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "loyalty_tiers" ADD COLUMN     "rewardAmount" DECIMAL(10,2);

-- AlterTable
ALTER TABLE "discount_codes" ADD COLUMN     "maxDiscount" DECIMAL(10,2),
ADD COLUMN     "minPurchase" DECIMAL(10,2);
