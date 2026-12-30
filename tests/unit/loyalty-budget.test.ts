import { test } from "node:test";
import assert from "node:assert/strict";
import { budgetProblem, budgetRows, budgetTotal, DEFAULT_LOYALTY_BUDGET } from "@/lib/loyalty-budget-shared";

test("presupuesto por defecto: 2% + 0.5% + 0.5% = 3%", () => {
  assert.equal(budgetTotal(DEFAULT_LOYALTY_BUDGET), 3);
});

test("filas del presupuesto: % de ventas, monto permitido y excedido", () => {
  const rows = budgetRows(10_000, { points: 200, welcome: 80, rewards: 20 }, DEFAULT_LOYALTY_BUDGET);
  const byKey = Object.fromEntries(rows.map((r) => [r.key, r]));
  assert.deepEqual([byKey.puntos.percent, byKey.puntos.targetAmount, byKey.puntos.over], [2, 200, false]);
  assert.deepEqual([byKey.bienvenida.percent, byKey.bienvenida.targetAmount, byKey.bienvenida.over], [0.8, 50, true]);
  assert.deepEqual([byKey.recompensas.percent, byKey.recompensas.over], [0.2, false]);
  assert.deepEqual([byKey.total.amount, byKey.total.percent, byKey.total.target, byKey.total.over], [300, 3, 3, false]);
});

test("sin ventas no hay porcentaje", () => {
  const rows = budgetRows(0, { points: 0, welcome: 0, rewards: 0 }, DEFAULT_LOYALTY_BUDGET);
  assert.ok(rows.every((r) => r.percent === null && !r.over));
});

test("valida rangos del presupuesto", () => {
  assert.equal(budgetProblem(DEFAULT_LOYALTY_BUDGET), null);
  assert.match(budgetProblem({ ...DEFAULT_LOYALTY_BUDGET, welcomePercent: -1 }) ?? "", /bienvenida/);
  assert.match(budgetProblem({ ...DEFAULT_LOYALTY_BUDGET, pointsPercent: NaN }) ?? "", /puntos/);
});
