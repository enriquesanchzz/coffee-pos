-- AlterTable
ALTER TABLE "product_variants" ADD COLUMN     "promoEndsAt" TIMESTAMP(3),
ADD COLUMN     "promoPrice" DECIMAL(10,2),
ADD COLUMN     "promoStartsAt" TIMESTAMP(3);

