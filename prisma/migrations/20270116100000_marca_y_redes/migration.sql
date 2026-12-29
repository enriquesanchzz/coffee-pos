-- AlterTable
ALTER TABLE "products" ADD COLUMN     "brand" TEXT;

-- AlterTable
ALTER TABLE "branches" ADD COLUMN     "publicFacebook" TEXT,
ADD COLUMN     "publicInstagram" TEXT,
ADD COLUMN     "publicTiktok" TEXT;
