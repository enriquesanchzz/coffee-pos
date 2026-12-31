-- Portada de la tienda: la frase que vende de cada producto y las
-- colecciones que salen en "¿Qué necesita hoy?". Solo agrega columnas.

-- AlterTable
ALTER TABLE "products" ADD COLUMN     "tagline" TEXT;

-- AlterTable
ALTER TABLE "collections" ADD COLUMN     "showAsNeed" BOOLEAN NOT NULL DEFAULT false;
