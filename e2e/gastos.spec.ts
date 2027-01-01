import { expect, test } from "@playwright/test";
import { db, loginAdmin, loginPin, PIN } from "./helpers";
import { DEFAULT_BRANCH_ID as BRANCH } from "../lib/constants";
import { zonedDateKey } from "../lib/time";
import { dateKeyToDb, monthRange, shiftMonth } from "../lib/expense-shared";

// Gastos de operación (Compras → Gastos, actions/expenses.ts) y la utilidad
// neta en Reportes → Utilidad. Un retiro de caja marcado como gasto también
// cuenta (actions/cash.ts).
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const today = zonedDateKey(new Date());
const month = today.slice(0, 7);

test.describe.configure({ mode: "serial" });

async function expensesOfMonth() {
  const { from, to } = monthRange(month);
  const agg = await db.expense.aggregate({
    where: { branchId: BRANCH, date: { gte: dateKeyToDb(from), lte: dateKeyToDb(to) } },
    _sum: { amount: true },
  });
  return agg._sum.amount?.toNumber() ?? 0;
}

test("registrar un gasto fijo y verlo restado en la utilidad neta", async ({ page }) => {
  await loginAdmin(page);
  await page.goto("/compras/gastos");
  await page.fill("#expense-description", `Renta local ${STAMP}`);
  await page.selectOption("#expense-category", "RENTA");
  await page.fill("#expense-amount", "8000");
  await page.getByLabel(/Gasto fijo de cada mes/).check();
  await page.getByRole("button", { name: "Registrar gasto" }).click();

  const list = page.getByTestId("gastos-mes");
  await expect(list.getByText(`Renta local ${STAMP}`)).toBeVisible();
  const saved = await db.expense.findFirstOrThrow({ where: { description: `Renta local ${STAMP}` } });
  expect(saved.isFixed).toBe(true);
  expect(saved.paymentMethod).toBe("TRANSFERENCIA");
  expect(saved.cashMovementId).toBeNull();

  const total = await expensesOfMonth();
  const { from } = monthRange(month);
  await page.goto(`/reportes?view=utilidad&from=${from}&to=${today}`);
  const card = page.getByTestId("utilidad-neta");
  // Lo del mes hasta hoy (puede haber gastos de otras pruebas con fecha de hoy o antes).
  const { _sum } = await db.expense.aggregate({
    where: { branchId: BRANCH, date: { gte: dateKeyToDb(from), lte: dateKeyToDb(today) } },
    _sum: { amount: true },
  });
  const upToToday = _sum.amount?.toNumber() ?? 0;
  expect(upToToday).toBeGreaterThanOrEqual(8000);
  expect(total).toBeGreaterThanOrEqual(upToToday);
  await expect(card.getByTestId("utilidad-gastos")).toHaveText(
    `−${upToToday.toLocaleString("es-MX", { style: "currency", currency: "MXN" })}`
  );
  await expect(card.getByText(/Renta: \$/)).toBeVisible();
});

test("copiar los gastos fijos del mes anterior una sola vez", async ({ page }) => {
  const previous = shiftMonth(month, -1);
  const admin = await db.employee.findFirstOrThrow({ where: { email: "ana@nomada.cafe" } });
  await db.expense.create({
    data: {
      branchId: BRANCH,
      date: dateKeyToDb(`${previous}-15`),
      category: "SERVICIOS",
      description: `Internet ${STAMP}`,
      amount: 599,
      paymentMethod: "TARJETA",
      isFixed: true,
      createdById: admin.id,
    },
  });

  await loginAdmin(page);
  await page.goto(`/compras/gastos?mes=${month}`);
  await page.getByRole("button", { name: /Copiar gastos fijos de/ }).click();
  await expect(page.getByText(/gastos? fijos? copiados?\./)).toBeVisible();
  await expect(page.getByTestId("gastos-mes").getByText(`Internet ${STAMP}`)).toBeVisible();

  const copy = await db.expense.findFirstOrThrow({ where: { description: `Internet ${STAMP}`, date: dateKeyToDb(`${month}-15`) } });
  expect(copy.isFixed).toBe(true);
  expect(copy.amount.toNumber()).toBe(599);

  // Otra vez: no se duplica.
  await page.getByRole("button", { name: /Copiar gastos fijos de/ }).click();
  await expect(page.getByText(/ya estaban copiados/)).toBeVisible();
  expect(await db.expense.count({ where: { description: `Internet ${STAMP}` } })).toBe(2);
});

test("un retiro de caja marcado como gasto queda en Gastos", async ({ page }) => {
  const shift = await db.shift.findFirst({ where: { branchId: BRANCH, status: "ABIERTO" } });
  test.skip(!shift, "Sin turno abierto en la base de prueba");

  await loginPin(page, PIN.ana);
  await page.goto("/caja");
  await page.getByRole("button", { name: "Movimiento de caja" }).click();
  await page.fill("#amount", "85");
  await page.fill("#reason", `Hielo ${STAMP}`);
  await page.getByLabel(/Es un gasto del negocio/).check();
  await page.selectOption("#expense-category", "OPERACION");
  await page.getByRole("button", { name: "Registrar retiro de $85.00" }).click();
  await expect(page.getByText(`Retiro · Hielo ${STAMP}`)).toBeVisible();

  const expense = await db.expense.findFirstOrThrow({ where: { description: `Hielo ${STAMP}` }, include: { cashMovement: true } });
  expect(expense.paymentMethod).toBe("EFECTIVO");
  expect(expense.category).toBe("OPERACION");
  expect(expense.cashMovement?.type).toBe("RETIRO");
  expect(expense.cashMovement?.amount.toNumber()).toBe(85);

  // En Gastos aparece "de la caja" y su monto ya no se puede cambiar.
  await loginAdmin(page);
  await page.goto("/compras/gastos");
  const row = page.getByTestId("gastos-mes").getByRole("listitem").filter({ hasText: `Hielo ${STAMP}` });
  await expect(row.getByText("de la caja")).toBeVisible();
  await row.getByRole("button", { name: `Editar Hielo ${STAMP}` }).click();
  await expect(page.locator("#expense-amount")).toBeDisabled();

  // Quitarlo deja el retiro en el corte.
  await page.getByRole("button", { name: "Cancelar" }).click();
  await row.getByRole("button", { name: `Quitar Hielo ${STAMP}` }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Quitar" }).click();
  await expect(row).toHaveCount(0);
  expect(await db.cashMovement.count({ where: { id: expense.cashMovementId! } })).toBe(1);
});

test("un barista no entra a Gastos", async ({ page }) => {
  await loginPin(page, PIN.luis);
  await page.goto("/compras/gastos");
  await expect(page).not.toHaveURL(/\/compras\/gastos/);
});
