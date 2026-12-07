-- Registro en línea (patadeperro.club/registro).
CREATE TYPE "CustomerSource" AS ENUM ('CAJA', 'WEB');

ALTER TABLE "customers"
  ADD COLUMN "source" "CustomerSource" NOT NULL DEFAULT 'CAJA',
  ADD COLUMN "webConfirmedAt" TIMESTAMP(3),
  ADD COLUMN "whatsappOptInAt" TIMESTAMP(3),
  ADD COLUMN "privacyAcceptedAt" TIMESTAMP(3);

ALTER TABLE "branches"
  ADD COLUMN "publicSiteName" TEXT,
  ADD COLUMN "publicLogoUrl" TEXT,
  ADD COLUMN "webSignupEnabled" BOOLEAN NOT NULL DEFAULT true;
