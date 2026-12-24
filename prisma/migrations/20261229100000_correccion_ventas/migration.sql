-- CreateEnum
CREATE TYPE "SaleCorrectionKind" AS ENUM ('PAGO', 'CLIENTE');

-- CreateTable
CREATE TABLE "sale_corrections" (
    "id" TEXT NOT NULL,
    "saleId" TEXT NOT NULL,
    "kind" "SaleCorrectionKind" NOT NULL,
    "summary" TEXT NOT NULL,
    "before" JSONB NOT NULL,
    "after" JSONB NOT NULL,
    "reason" TEXT NOT NULL,
    "employeeId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sale_corrections_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "sale_corrections_saleId_idx" ON "sale_corrections"("saleId");

-- AddForeignKey
ALTER TABLE "sale_corrections" ADD CONSTRAINT "sale_corrections_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "sales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_corrections" ADD CONSTRAINT "sale_corrections_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

