import { expect, test } from "@playwright/test";
import { db, loginAdmin, loginPin, PIN } from "./helpers";

// Conciliación de pagos (Reportes → Conciliación): tarjeta por día contra
// el depósito de la terminal, y transferencias confirmadas en el banco.
test.describe.configure({ mode: "serial" });

// Un día viejo, sin otras ventas de las pruebas. Ciudad de México = UTC-6.
const DAY = "2024-02-07";
const MONTH = DAY.slice(0, 7);
const AT_NOON = new Date(`${DAY}T18:00:00Z`);
const saleIds: string[] = [];

async function createSale(total: number, method: "TARJETA" | "TRANSFERENCIA", note?: string) {
  const shift = await db.shift.findFirstOrThrow({ orderBy: { openedAt: "asc" } });
  const sale = await db.sale.create({
    data: {
      branchId: shift.branchId,
      shiftId: shift.id,
      employeeId: shift.cashierId,
      subtotal: total,
      total,
      createdAt: AT_NOON,
      payments: { create: { method, amount: total, note } },
    },
  });
  saleIds.push(sale.id);
  return sale;
}

async function baseline(method: "TARJETA" | "TRANSFERENCIA") {
  const agg = await db.salePayment.aggregate({
    _sum: { amount: true },
    where: {
      method,
      sale: { status: "COMPLETADA", createdAt: { gte: new Date(`${DAY}T06:00:00Z`), lt: new Date("2024-02-08T06:00:00Z") } },
    },
  });
  return agg._sum.amount?.toNumber() ?? 0;
}

function mxn(value: number) {
  return new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(value);
}

let cardBase = 0;

test.beforeAll(async () => {
  await db.paymentReconciliation.deleteMany({ where: { date: new Date(`${DAY}T00:00:00Z`) } });
  cardBase = await baseline("TARJETA");
  await createSale(500, "TARJETA");
  await createSale(250.5, "TARJETA");
  await createSale(300, "TRANSFERENCIA", "REF-E2E-77");
});

test.afterAll(async () => {
  await db.paymentReconciliation.deleteMany({ where: { date: new Date(`${DAY}T00:00:00Z`) } });
  await db.salePayment.deleteMany({ where: { saleId: { in: saleIds } } });
  await db.sale.deleteMany({ where: { id: { in: saleIds } } });
});

test("conciliar la tarjeta del día: diferencia con nota, luego cuadra", async ({ page }) => {
  const expected = cardBase + 750.5;
  await loginAdmin(page);
  await page.goto(`/reportes/conciliacion?mes=${MONTH}`);
  await expect(page.getByRole("link", { name: "Conciliación", exact: true })).toHaveAttribute("aria-current", "page");
  const row = page.getByTestId(`dia-${DAY}-TARJETA`);
  await expect(row).toContainText(mxn(expected));
  await expect(row).toContainText("Pendiente");

  await row.getByRole("button", { name: /Conciliar/ }).click();
  await row.getByLabel("Depósito de la terminal").fill(String(expected - 30.5));
  await row.getByLabel("Comisión").fill("20");
  await expect(row.getByTestId("diferencia-previa")).toHaveText(`Diferencia ${mxn(-10.5)}`);
  await row.getByRole("button", { name: "Guardar" }).click();
  await expect(row.getByText("escribe en la nota", { exact: false })).toBeVisible();

  await row.getByLabel(/Nota/).fill("Falta un voucher");
  await row.getByRole("button", { name: "Guardar" }).click();
  await expect(row).toContainText("Con diferencia");
  await expect(row).toContainText(`Diferencia ${mxn(-10.5)}`);

  const saved = await db.paymentReconciliation.findFirstOrThrow({ where: { date: new Date(`${DAY}T00:00:00Z`), method: "TARJETA" } });
  expect(saved.expected.toNumber()).toBe(expected);
  expect(saved.fee.toNumber()).toBe(20);
  expect(saved.note).toBe("Falta un voucher");

  await row.getByRole("button", { name: /Corregir/ }).click();
  await row.getByLabel("Depósito de la terminal").fill(String(expected - 20));
  await expect(row.getByTestId("diferencia-previa")).toHaveText("Cuadra");
  await row.getByRole("button", { name: "Guardar" }).click();
  await expect(row).toContainText("Cuadra");

  const audit = await db.auditLog.findFirst({ where: { action: "pagos.conciliar" }, orderBy: { createdAt: "desc" } });
  expect(audit?.summary).toContain(DAY);
});

test("si después se anula una venta, el día queda por revisar", async ({ page }) => {
  await db.sale.update({ where: { id: saleIds[1] }, data: { status: "CANCELADA", cancelledAt: new Date() } });
  await loginAdmin(page);
  await page.goto(`/reportes/conciliacion?mes=${MONTH}`);
  const row = page.getByTestId(`dia-${DAY}-TARJETA`);
  await expect(row).toContainText("Cambió, revisar");
  await expect(row).toContainText(mxn(cardBase + 500));
  await expect(row).toContainText(`Diferencia ${mxn(250.5)}`);
});

test("confirmar una transferencia en el banco", async ({ page }) => {
  await loginAdmin(page);
  await page.goto(`/reportes/conciliacion?mes=${MONTH}`);
  await page.getByRole("button", { name: "Transferencia", exact: true }).click();
  const list = page.getByTestId("transferencias");
  const item = list.locator("li", { hasText: "REF-E2E-77" });
  await expect(item).toContainText(mxn(300));
  const pending = Number(await page.getByTestId("transferencias-pendientes").innerText());

  await item.getByRole("button", { name: /^Confirmar transferencia/ }).click();
  await expect(page.getByTestId("transferencias-pendientes")).toHaveText(String(pending - 1));
  await expect(page.getByText("REF-E2E-77")).toHaveCount(0);

  const payment = await db.salePayment.findFirstOrThrow({ where: { saleId: saleIds[2] } });
  expect(payment.verifiedAt).not.toBeNull();
  expect(await db.auditLog.count({ where: { action: "pagos.confirmar", entityId: saleIds[2] } })).toBe(1);

  // Con "Mostrar también las ya confirmadas" aparece y se puede deshacer.
  await page.getByLabel("Mostrar también las ya confirmadas").check();
  const again = page.getByTestId("transferencias").locator("li", { hasText: "REF-E2E-77" });
  await expect(again).toContainText("Confirmada");
  await again.getByRole("button", { name: /^Quitar confirmación/ }).click();
  await expect(page.getByTestId("transferencias-pendientes")).toHaveText(String(pending));
});

test("un barista no entra a la conciliación", async ({ page }) => {
  await loginPin(page, PIN.luis);
  await page.goto("/reportes/conciliacion");
  await page.waitForURL(/\/administracion\/login|\/pos/);
});
