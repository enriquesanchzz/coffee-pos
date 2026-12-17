-- AlterTable
ALTER TABLE "branches" ADD COLUMN     "publicBusinessUnits" "BusinessUnit"[] DEFAULT ARRAY['CAFE', 'PET_SHOP']::"BusinessUnit"[];

