-- "Talla y medidas" se separa en Talla, Medidas de ropa y Tamaño
-- (lib/product-traits.ts). Los datos se pasan en la migración siguiente:
-- un valor nuevo de enum no se puede usar en la misma transacción.
ALTER TYPE "ProductTrait" ADD VALUE IF NOT EXISTS 'MEDIDAS';
ALTER TYPE "ProductTrait" ADD VALUE IF NOT EXISTS 'TAMANO';
