-- CreateEnum
CREATE TYPE "ItemCondition" AS ENUM ('LIKE_NEW', 'VERY_GOOD', 'GOOD');

-- CreateEnum
CREATE TYPE "ChewLevel" AS ENUM ('SOFT', 'MODERATE', 'STRONG');

-- AlterTable
ALTER TABLE "branches" ADD COLUMN     "storeSizeGuide" JSONB;

-- AlterTable
ALTER TABLE "product_variants" ADD COLUMN     "backCm" DECIMAL(5,1),
ADD COLUMN     "chestCm" DECIMAL(5,1),
ADD COLUMN     "neckCm" DECIMAL(5,1),
ADD COLUMN     "weightMaxKg" DECIMAL(5,1),
ADD COLUMN     "weightMinKg" DECIMAL(5,1);

-- AlterTable
ALTER TABLE "products" ADD COLUMN     "breedExamples" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "chewLevel" "ChewLevel",
ADD COLUMN     "condition" "ItemCondition",
ADD COLUMN     "conditionNote" TEXT,
ADD COLUMN     "keyPoints" TEXT[] DEFAULT ARRAY[]::TEXT[];

