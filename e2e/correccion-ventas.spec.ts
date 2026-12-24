import { expect, test, type Page } from "@playwright/test";
import { addProduct, db, loginAdmin, loginPin, payExactCash, PIN } from "./helpers";
import { DEFAULT_BRANCH_ID as BRANCH } from "../lib/constants";

// Corregir una venta cobrada (Ventas → detalle): forma de pago con el turno
// abierto y cliente (los puntos pasan del anterior al nuevo), con motivo,
// historial y bitácora.
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const PRODUCT = `Galleta Corrección ${STAMP}`;
const ANA = `Ana Corrección ${STAMP}`;
const BETO = `Beto Corrección ${STAMP}`;

let saleId = "";
let ana = "";
let beto = "";

test.describe.configure({ mode: "serial" });

async function points(customerId: string) {
  const rows = await db.loyaltyPointsEntry.findMany({ where: { customerId, saleId, program: "GLOBAL" } });
  return rows.reduce((sum, r) => sum + r.points, 0);
}

async function openSale(page: Page) {
  await page.goto(`/ventas/${saleId}`);
  await expect(page.getByRole("heading", { name: "Corregir la venta" })).toBeVisible();
}

test.beforeAll(async () => {
  const category = await db.productCategory.create({ data: { name: `Corrección ${STAMP}`, businessUnit: "PET_SHOP" } });
  await db.product.create({
    data: {
      name: PRODUCT,
      categoryId: category.id,
      type: "REVENTA_DIRECTA",
      isPerishable: false,
      variants: { create: [{ name: "Única", price: 240 }] },
      branchProducts: { create: { branchId: BRANCH } },
    },
  });
  ana = (await db.customer.create({ data: { name: ANA, phone: `38${STAMP}` } })).id;
  beto = (await db.customer.create({ data: { name: BETO, phone: `39${STAMP}` } })).id;
});

test.afterAll(async () => {
  await db.product.updateMany({ where: { name: PRODUCT }, data: { isActive: false } });
});

test("corrige la forma de pago de una venta con el turno abierto", async ({ page }) => {
  await loginPin(page, PIN.ana);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await addProduct(page, PRODUCT);
  await payExactCash(page);
  const sale = await db.sale.findFirstOrThrow({
    where: { items: { some: { productVariant: { product: { name: PRODUCT } } } } },
    orderBy: { createdAt: "desc" },
    include: { payments: true },
  });
  saleId = sale.id;
  expect(sale.payments.map((p) => p.method)).toEqual(["EFECTIVO"]);

  await loginAdmin(page);
  await openSale(page);
  await page.getByRole("button", { name: "Corregir forma de pago" }).click();
  const dialog = page.getByRole("dialog", { name: "Corregir forma de pago" });
  await dialog.getByLabel(/^Pago de \$240\.00/).selectOption("TARJETA");
  await expect(dialog.getByRole("button", { name: "Guardar corrección" })).toBeDisabled();
  await dialog.getByLabel("Motivo (queda en la bitácora)").fill("Se marcó efectivo y pagó con tarjeta");
  await dialog.getByRole("button", { name: "Guardar corrección" }).click();
  await expect(page.getByText("Forma de pago corregida.")).toBeVisible();

  const corrections = page.getByRole("list", { name: "Correcciones" });
  await expect(corrections).toContainText("Pago de $240.00: Efectivo → Tarjeta");
  await expect(corrections).toContainText("Se marcó efectivo y pagó con tarjeta");
  const payment = await db.salePayment.findFirstOrThrow({ where: { saleId } });
  expect(payment.method).toBe("TARJETA");
  const audit = await db.auditLog.findFirstOrThrow({ where: { action: "ventas.correccion", entityId: saleId } });
  expect(audit.summary).toContain("Pago de $240.00: Efectivo → Tarjeta. Motivo: Se marcó efectivo y pagó con tarjeta");
});

test("corrige el cliente y los puntos pasan al cliente correcto", async ({ page }) => {
  await loginAdmin(page);
  await openSale(page);

  // Faltó poner el cliente: se le asigna a Ana y recibe los puntos.
  await page.getByRole("button", { name: "Corregir cliente" }).click();
  let dialog = page.getByRole("dialog", { name: "Corregir cliente" });
  await dialog.getByLabel("Cliente correcto").fill(ANA);
  await dialog.getByRole("option", { name: new RegExp(ANA) }).click();
  await dialog.getByLabel("Motivo (queda en la bitácora)").fill("No se capturó el cliente");
  await dialog.getByRole("button", { name: "Guardar corrección" }).click();
  await expect(page.getByText(`La venta ahora es de ${ANA}.`)).toBeVisible();
  expect((await db.sale.findUniqueOrThrow({ where: { id: saleId } })).customerId).toBe(ana);
  const anaPoints = await points(ana);
  expect(await db.loyaltyPointsEntry.count({ where: { saleId, customerId: ana, reason: "VENTA", program: "GLOBAL" } })).toBe(1);

  // Era de Beto: Ana pierde los puntos de esta compra y Beto los recibe.
  await page.getByRole("button", { name: "Corregir cliente" }).click();
  dialog = page.getByRole("dialog", { name: "Corregir cliente" });
  await expect(dialog).toContainText(`Cliente actual: ${ANA}`);
  await dialog.getByLabel("Cliente correcto").fill(BETO);
  await dialog.getByRole("option", { name: new RegExp(BETO) }).click();
  await dialog.getByLabel("Motivo (queda en la bitácora)").fill("Era la compra de Beto");
  await dialog.getByRole("button", { name: "Guardar corrección" }).click();
  await expect(page.getByText(`La venta ahora es de ${BETO}.`)).toBeVisible();
  expect((await db.sale.findUniqueOrThrow({ where: { id: saleId } })).customerId).toBe(beto);
  expect(await points(ana)).toBe(0);
  expect(await points(beto)).toBe(anaPoints);
  await expect(page.getByRole("list", { name: "Correcciones" })).toContainText(`Cliente: ${ANA} → ${BETO}`);

  // Regresarla a Ana no se permite (ya recibió y perdió sus puntos).
  await page.getByRole("button", { name: "Corregir cliente" }).click();
  dialog = page.getByRole("dialog", { name: "Corregir cliente" });
  await dialog.getByLabel("Cliente correcto").fill(ANA);
  await dialog.getByRole("option", { name: new RegExp(ANA) }).click();
  await dialog.getByLabel("Motivo (queda en la bitácora)").fill("Regresarla");
  await dialog.getByRole("button", { name: "Guardar corrección" }).click();
  await expect(dialog.getByText(`Esta venta ya fue de ${ANA}`)).toBeVisible();

  // Quitar el cliente.
  await dialog.getByRole("checkbox", { name: "Dejar la venta sin cliente" }).check();
  await dialog.getByLabel("Motivo (queda en la bitácora)").fill("Venta de mostrador sin cliente");
  await dialog.getByRole("button", { name: "Guardar corrección" }).click();
  await expect(page.getByText("La venta quedó sin cliente.")).toBeVisible();
  expect((await db.sale.findUniqueOrThrow({ where: { id: saleId } })).customerId).toBeNull();
  expect(await points(beto)).toBe(0);
});

test("con el turno cerrado ya no se corrige la forma de pago", async ({ page }) => {
  // Una venta de un turno ya cerrado (copia directa en la base).
  const sale = await db.sale.findUniqueOrThrow({ where: { id: saleId } });
  const closed = await db.shift.create({
    data: { branchId: BRANCH, type: "MATUTINO", status: "CERRADO", cashierId: sale.employeeId, closedAt: new Date() },
  });
  const old = await db.sale.create({
    data: {
      branchId: BRANCH,
      shiftId: closed.id,
      employeeId: sale.employeeId,
      subtotal: 100,
      total: 100,
      payments: { create: { method: "EFECTIVO", amount: 100 } },
    },
  });
  await loginAdmin(page);
  await page.goto(`/ventas/${old.id}`);
  await expect(page.getByRole("button", { name: "Corregir forma de pago" })).toBeDisabled();
  await expect(page.getByText("El turno de esta venta ya se cerró")).toBeVisible();
  await expect(page.getByRole("button", { name: "Corregir cliente" })).toBeEnabled();
});
