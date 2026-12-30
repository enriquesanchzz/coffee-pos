-- Presupuesto de recompensas (% de las ventas) para el reporte de lealtad.
-- Solo agrega columnas con sus valores (2% / 0.5% / 0.5%).

-- AlterTable
ALTER TABLE "branches" ADD COLUMN     "loyaltyBudgetPointsPercent" DECIMAL(5,2) NOT NULL DEFAULT 2,
ADD COLUMN     "loyaltyBudgetRewardsPercent" DECIMAL(5,2) NOT NULL DEFAULT 0.5,
ADD COLUMN     "loyaltyBudgetWelcomePercent" DECIMAL(5,2) NOT NULL DEFAULT 0.5;

