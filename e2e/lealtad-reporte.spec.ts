import { expect, test } from "@playwright/test";
import { db, loginAdmin } from "./helpers";
import { addDaysToKey, zonedStartOfDay } from "../lib/time";
import { DEFAULT_BRANCH_ID as BRANCH } from "../lib/constants";

// Reportes → Lealtad y el presupuesto de recompensas. Los datos van en un
// día de 2001 que ninguna otra prueba usa (distinto en cada corrida) y se
// borran al terminar.
const RUN = Date.now() % 1000000;
const DAY = addDaysToKey("2001-01-01", RUN % 300);
const at = (hour: number) => new Date(zonedStartOfDay(DAY).getTime() + hour * 3_600_000);

const created = { employeeId: "", shiftId: "", customerId: "", saleIds: [] as string[], codeIds: [] as string[] };

test.beforeAll(async () => {
  await db.branch.update({ where: { id: BRANCH }, data: { loyaltyPointValue: 1 } });
  const employee = await db.employee.create({ data: { name: `Cajera Lealtad ${RUN}`, isActive: false } });
  const shift = await db.shift.create({
    data: { branchId: BRANCH, type: "MATUTINO", status: "CERRADO", cashierId: employee.id, openedAt: at(8), closedAt: at(20) },
  });
  const customer = await db.customer.create({ data: { name: `Reporte Lealtad ${RUN}`, createdAt: at(9) } });
  Object.assign(created, { employeeId: employee.id, shiftId: shift.id, customerId: customer.id });
  const base = { branchId: BRANCH, shiftId: shift.id, employeeId: employee.id, customerId: customer.id };

  const welcome = await db.discountCode.create({
    data: { code: `BIENVENIDA-R${RUN}`, type: "MONTO_FIJO", value: 20, customerId: customer.id, usedAt: at(11) },
  });
  const tierCode = await db.discountCode.create({
    data: { code: `NIVEL-R${RUN}`, type: "MONTO_FIJO", value: 20, businessUnit: "PET_SHOP", customerId: customer.id },
  });
  created.codeIds.push(welcome.id, tierCode.id);

  // $1,000 con $50 en puntos: gana 19.
  const withPoints = await db.sale.create({
    data: { ...base, subtotal: 1000, total: 950, discountTotal: 50, pointsRedeemed: 50, pointsDiscount: 50, createdAt: at(10) },
  });
  // $600 con la bienvenida de $20: gana 11 y cruza un nivel.
  const withWelcome = await db.sale.create({
    data: { ...base, subtotal: 600, total: 580, discountTotal: 20, discountCodeId: welcome.id, createdAt: at(11) },
  });
  // Anulada: no cuenta ni en ventas ni en puntos.
  const cancelled = await db.sale.create({ data: { ...base, subtotal: 500, total: 500, status: "CANCELADA", createdAt: at(12) } });
  created.saleIds.push(withPoints.id, withWelcome.id, cancelled.id);

  const entry = (saleId: string, reason: "GANADO" | "CANJE", points: number, amount = 0) => ({
    customerId: customer.id,
    program: "PET_SHOP" as const,
    saleId,
    reason,
    points,
    amount,
    createdAt: at(13),
  });
  await db.loyaltyWalletEntry.createMany({
    data: [entry(withPoints.id, "CANJE", -50, -50), entry(withPoints.id, "GANADO", 19), entry(withWelcome.id, "GANADO", 11), entry(cancelled.id, "GANADO", 10)],
  });
  // Apartados en un pedido en línea sin cobrar: no cuentan como canjeados.
  await db.loyaltyWalletEntry.create({
    data: { customerId: customer.id, program: "PET_SHOP", reason: "CANJE", points: -15, amount: -15, note: `Pedido PDP-R${RUN}`, createdAt: at(13) },
  });
  await db.loyaltyTierGrant.create({
    data: { customerId: customer.id, program: "PET_SHOP", pointsRequired: 10, cycle: 0, saleId: withWelcome.id, discountCodeId: tierCode.id, createdAt: at(11) },
  });
});

test.afterAll(async () => {
  await db.loyaltyTierGrant.deleteMany({ where: { customerId: created.customerId } });
  await db.loyaltyWalletEntry.deleteMany({ where: { customerId: created.customerId } });
  await db.sale.deleteMany({ where: { id: { in: created.saleIds } } });
  await db.discountCode.deleteMany({ where: { id: { in: created.codeIds } } });
  await db.customer.deleteMany({ where: { id: created.customerId } });
  await db.shift.deleteMany({ where: { id: created.shiftId } });
  await db.employee.deleteMany({ where: { id: created.employeeId } });
  await db.branch.update({
    where: { id: BRANCH },
    data: { loyaltyBudgetPointsPercent: 2, loyaltyBudgetWelcomePercent: 0.5, loyaltyBudgetRewardsPercent: 0.5 },
  });
});

test("reporte de lealtad: ventas, puntos, cupones y presupuesto del periodo", async ({ page }) => {
  await loginAdmin(page);
  await page.goto(`/reportes?view=lealtad&from=${DAY}&to=${DAY}`);
  const summary = page.getByTestId("lealtad-resumen");
  // Ventas: $950 + $580 (la anulada no cuenta).
  await expect(summary.getByText("Ventas totales").locator("..")).toContainText("$1,530.00");
  // 19 + 11 generados; 50 canjeados.
  await expect(summary.getByText("Puntos generados").locator("..")).toContainText("30 pts");
  await expect(summary.getByText("Puntos canjeados").locator("..")).toContainText("50 pts");
  // $50 en puntos + $20 de la bienvenida = $70, 4.58% de $1,530.
  await expect(summary.getByText("Costo de recompensas").locator("..")).toContainText("$70.00");
  await expect(summary.getByText("Costo de recompensas").locator("..")).toContainText("4.58% de las ventas");
  await expect(summary.getByText("Cupones emitidos").locator("..")).toContainText("2");

  const coupons = page.getByTestId("lealtad-cupones");
  await expect(coupons.getByRole("row", { name: /Bienvenida/ })).toContainText(/1\s*1\s*\$20\.00/);
  await expect(coupons.getByRole("row", { name: /Niveles/ })).toContainText(/1\s*0\s*\$0\.00/);

  // Presupuesto con $1,530: puntos 2% = $30.60 (usado $30); bienvenida 0.5% = $7.65 (usado $20).
  const budget = page.getByTestId("lealtad-presupuesto");
  await expect(budget.getByRole("row", { name: /Puntos generados/ })).toContainText("$0.60");
  await expect(budget.getByRole("row", { name: /Cupones de bienvenida/ })).toContainText("Excedido $12.35");
  await expect(budget.getByRole("row", { name: /^Total/ })).toContainText("3% · $45.90");

  // El presupuesto se cambia en Clientes → Lealtad.
  await page.goto("/clientes/lealtad");
  await page.getByLabel("Bienvenida (%)", { exact: true }).fill("1.5");
  await expect(page.getByTestId("presupuesto-total")).toContainText("Total: 4%");
  const card = page.getByTestId("presupuesto-total").locator("xpath=ancestor::*[.//button[normalize-space()='Guardar']][1]");
  await card.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect
    .poll(async () => (await db.branch.findUniqueOrThrow({ where: { id: BRANCH } })).loyaltyBudgetWelcomePercent.toNumber())
    .toBe(1.5);
  // 1.5% de $1,530 = $22.95; usado $20.
  await page.goto(`/reportes?view=lealtad&from=${DAY}&to=${DAY}`);
  await expect(page.getByTestId("lealtad-presupuesto").getByRole("row", { name: /Cupones de bienvenida/ })).toContainText("$2.95");
});
