-- CreateTable
CREATE TABLE "system_errors" (
    "id" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "context" TEXT,
    "message" TEXT NOT NULL,
    "stack" TEXT,
    "path" TEXT,
    "count" INTEGER NOT NULL DEFAULT 1,
    "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),
    "resolvedById" TEXT,

    CONSTRAINT "system_errors_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "system_errors_fingerprint_key" ON "system_errors"("fingerprint");

-- CreateIndex
CREATE INDEX "system_errors_lastSeenAt_idx" ON "system_errors"("lastSeenAt");

-- CreateIndex
CREATE INDEX "system_errors_resolvedAt_idx" ON "system_errors"("resolvedAt");

-- AddForeignKey
ALTER TABLE "system_errors" ADD CONSTRAINT "system_errors_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

