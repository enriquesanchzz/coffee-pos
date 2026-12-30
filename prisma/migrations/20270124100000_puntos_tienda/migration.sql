-- Puntos de lealtad usados en pedidos de la tienda en línea. Solo agrega
-- columnas con valor por omisión: la versión anterior las ignora.
ALTER TABLE "online_orders" ADD COLUMN     "pointsDiscount" DECIMAL(10,2) NOT NULL DEFAULT 0,
ADD COLUMN     "pointsUsed" INTEGER NOT NULL DEFAULT 0;
