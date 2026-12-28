-- AlterTable
ALTER TABLE "delivery_zones" ADD COLUMN     "freeFrom" DECIMAL(10,2);


-- El envío gratis general pasa a cada zona con el mismo monto.
UPDATE "delivery_zones" z
SET "freeFrom" = b."storeFreeDeliveryFrom"
FROM "branches" b
WHERE b."id" = z."branchId" AND b."storeFreeDeliveryFrom" IS NOT NULL;
