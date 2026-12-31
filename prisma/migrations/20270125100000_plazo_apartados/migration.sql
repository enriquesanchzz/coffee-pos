-- Plazo para liquidar un apartado (Configuración → Caja). Solo agrega una
-- columna: la versión anterior la ignora. Los apartados que ya existen
-- conservan su fecha.
ALTER TABLE "branches" ADD COLUMN     "layawayDays" INTEGER NOT NULL DEFAULT 30;
