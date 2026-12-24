-- AlterEnum
ALTER TYPE "CustomerSource" ADD VALUE 'IMPORTADO';

-- AlterTable
ALTER TABLE "customers" ADD COLUMN     "mergedAt" TIMESTAMP(3),
ADD COLUMN     "mergedIntoId" TEXT,
ADD COLUMN     "tags" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateIndex
CREATE INDEX "customers_mergedIntoId_idx" ON "customers"("mergedIntoId");

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_mergedIntoId_fkey" FOREIGN KEY ("mergedIntoId") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "customer_duplicate_dismissals" (
    "pairKey" TEXT NOT NULL,
    "dismissedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_duplicate_dismissals_pkey" PRIMARY KEY ("pairKey")
);

