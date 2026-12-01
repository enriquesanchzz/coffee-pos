-- AlterTable
ALTER TABLE "branches" ADD COLUMN     "requirePinPerSale" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "employees" ADD COLUMN     "badgeCode" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "employees_badgeCode_key" ON "employees"("badgeCode");

