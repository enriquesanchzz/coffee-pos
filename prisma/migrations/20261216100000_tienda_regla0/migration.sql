-- Regla 0 de la tienda: ciudad, horario estructurado, formas de pago y días de cambio en la configuración; destacados.
-- AlterTable
ALTER TABLE "branches" ADD COLUMN     "publicCity" TEXT,
ADD COLUMN     "publicHoursClose" TEXT,
ADD COLUMN     "publicHoursDays" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
ADD COLUMN     "publicHoursOpen" TEXT,
ADD COLUMN     "storePaymentMethods" "PaymentMethod"[] DEFAULT ARRAY['EFECTIVO', 'TARJETA', 'TRANSFERENCIA']::"PaymentMethod"[],
ADD COLUMN     "storeReturnDays" INTEGER NOT NULL DEFAULT 7;

-- AlterTable
ALTER TABLE "products" ADD COLUMN     "featured" BOOLEAN NOT NULL DEFAULT false;

