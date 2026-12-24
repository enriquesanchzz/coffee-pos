-- AlterTable
ALTER TABLE "products" ADD COLUMN     "deletedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "trash_items" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "detail" TEXT,
    "data" JSONB NOT NULL,
    "deletedById" TEXT,
    "deletedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "trash_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "trash_items_expiresAt_idx" ON "trash_items"("expiresAt");

-- CreateIndex
CREATE INDEX "trash_items_kind_entityId_idx" ON "trash_items"("kind", "entityId");

-- AddForeignKey
ALTER TABLE "trash_items" ADD CONSTRAINT "trash_items_deletedById_fkey" FOREIGN KEY ("deletedById") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

