-- AlterTable
ALTER TABLE "customers" ADD COLUMN     "isWholesale" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "product_variants" ADD COLUMN     "wholesaleMinQty" INTEGER,
ADD COLUMN     "wholesalePrice" DECIMAL(10,2);

-- AlterTable
ALTER TABLE "sale_items" ADD COLUMN     "isWholesale" BOOLEAN NOT NULL DEFAULT false;

