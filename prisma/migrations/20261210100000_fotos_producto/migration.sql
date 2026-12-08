-- Galería de fotos del producto (además de la principal, imageUrl).
ALTER TABLE "products" ADD COLUMN "imageUrls" TEXT[] DEFAULT ARRAY[]::TEXT[];
