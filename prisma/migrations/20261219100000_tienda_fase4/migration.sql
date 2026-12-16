-- AlterTable
ALTER TABLE "branches" ADD COLUMN     "storeLoyaltyText" TEXT;

-- AlterTable
ALTER TABLE "collections" ADD COLUMN     "bannerCta" TEXT,
ADD COLUMN     "bannerText" TEXT,
ADD COLUMN     "bannerTitle" TEXT;


-- Texto sugerido de la franja de lealtad (Fase 4); se edita o se borra en
-- Configuración → Sitio web.
UPDATE "branches" SET "storeLoyaltyText" = 'Gana puntos en cada compra' WHERE "storeLoyaltyText" IS NULL;
