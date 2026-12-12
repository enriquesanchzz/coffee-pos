-- Rediseño UX del POS, fase 2: extras curados y redondeo de precios
-- calculados. Solo agrega columnas con valor por defecto; no borra nada.
ALTER TABLE "ingredients" ADD COLUMN "soldAsExtra" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "ingredients" ADD COLUMN "extraName" TEXT;
ALTER TABLE "branches" ADD COLUMN "priceRoundingStep" DECIMAL(4,2) NOT NULL DEFAULT 1;
