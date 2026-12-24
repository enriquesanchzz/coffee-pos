-- CreateTable
CREATE TABLE "cash_drawer_config" (
    "branchId" TEXT NOT NULL,
    "mode" TEXT NOT NULL DEFAULT 'APAGADO',
    "host" TEXT,
    "port" INTEGER NOT NULL DEFAULT 9100,
    "queue" TEXT,
    "pin" INTEGER NOT NULL DEFAULT 0,
    "openOnCash" BOOLEAN NOT NULL DEFAULT true,
    "lastOpenedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "lastErrorAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cash_drawer_config_pkey" PRIMARY KEY ("branchId")
);

