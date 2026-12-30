// Presupuesto de recompensas de lealtad (% de las ventas). Es un indicador
// del reporte (Reportes → Lealtad): nunca quita ni bloquea recompensas ya
// generadas. Sin imports de servidor: lo usan la configuración y las pruebas.

export type LoyaltyBudget = {
  // Valor de los puntos generados (lo que se le debe al cliente).
  pointsPercent: number;
  // Cupones de bienvenida usados.
  welcomePercent: number;
  // Cupones de cumpleaños y de nivel usados.
  rewardsPercent: number;
};

export const DEFAULT_LOYALTY_BUDGET: LoyaltyBudget = { pointsPercent: 2, welcomePercent: 0.5, rewardsPercent: 0.5 };

export const BUDGET_PERCENT_MAX = 50;

export function budgetTotal(budget: LoyaltyBudget): number {
  return round2(budget.pointsPercent + budget.welcomePercent + budget.rewardsPercent);
}

export function budgetProblem(budget: LoyaltyBudget): string | null {
  const fields: [number, string][] = [
    [budget.pointsPercent, "El presupuesto de puntos"],
    [budget.welcomePercent, "El presupuesto de bienvenida"],
    [budget.rewardsPercent, "El presupuesto de cumpleaños y niveles"],
  ];
  for (const [value, label] of fields) {
    if (!Number.isFinite(value) || value < 0 || value > BUDGET_PERCENT_MAX) {
      return `${label} debe estar entre 0% y ${BUDGET_PERCENT_MAX}%.`;
    }
  }
  return null;
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

// Una fila del presupuesto: lo que se gastó contra lo planeado.
export type BudgetRow = {
  key: "puntos" | "bienvenida" | "recompensas" | "total";
  label: string;
  amount: number;
  // % de las ventas (null si no hubo ventas).
  percent: number | null;
  target: number;
  // Monto que permitía el presupuesto con esas ventas.
  targetAmount: number;
  over: boolean;
};

export function budgetRows(
  sales: number,
  spent: { points: number; welcome: number; rewards: number },
  budget: LoyaltyBudget
): BudgetRow[] {
  const row = (key: BudgetRow["key"], label: string, amount: number, target: number): BudgetRow => {
    const percent = sales > 0 ? round2((amount / sales) * 100) : null;
    const targetAmount = round2((sales * target) / 100);
    return { key, label, amount: round2(amount), percent, target, targetAmount, over: amount > targetAmount + 0.005 };
  };
  return [
    row("puntos", "Puntos generados", spent.points, budget.pointsPercent),
    row("bienvenida", "Cupones de bienvenida", spent.welcome, budget.welcomePercent),
    row("recompensas", "Cumpleaños y niveles", spent.rewards, budget.rewardsPercent),
    row("total", "Total", spent.points + spent.welcome + spent.rewards, budgetTotal(budget)),
  ];
}
