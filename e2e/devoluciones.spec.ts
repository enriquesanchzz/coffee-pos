import { expect, test, type Page } from "@playwright/test";
import { addProduct, db, loginAdmin, loginPin, payExactCash, PIN, stockOf } from "./helpers";
import { saleFolio } from "../lib/folio";
import { DEFAULT_BRANCH_ID as BRANCH, DEFAULT_STOCK_LOCATION_ID as LOCATION } from "../lib/constants";

// Devoluciones y cambios en caja (actions/pos.ts createSaleReturn):
// reembolso en efectivo (sale de la caja), cambio con vale (se cobra como
// forma de pago en el POS), merma de lo dañado y el saldo del vale de vuelta
// si se anula la venta que lo usó.
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const COLLAR = `Collar Devolución ${STAMP}`;
const CORREA = `Correa Devolución ${STAMP}`;

let collar = { variantId: "", stockId: "" };
let correa = { variantId: "", stockId: "" };
let saleId = "";
let voucherCode = "";

test.describe.configure({ mode: "serial" });

async function petProduct(name: string, price: number, stock: number) {
  const category = await db.productCategory.upsert({
    where: { name: `Devoluciones ${STAMP}` },
    update: {},
    create: { name: `Devoluciones ${STAMP}`, businessUnit: "PET_SHOP" },
  });
  const product = await db.product.create({
    data: {
      name,
      categoryId: category.id,
      type: "REVENTA_DIRECTA",
      isPerishable: false,
      variants: { create: [{ name: "Única", price }] },
      branchProducts: { create: { branchId: BRANCH } },
    },
    include: { variants: true },
  });
  const stockCategory = await db.ingredientCategory.upsert({ where: { name: "Pet Shop" }, update: {}, create: { name: "Pet Shop" } });
  const item = await db.ingredient.create({
    data: { name: `${name} — Única`, categoryId: stockCategory.id, kind: "ATOMICO", baseUnit: "PIEZA", purchaseUnit: "PIEZA" },
  });
  await db.productVariant.update({ where: { id: product.variants[0].id }, data: { stockItemId: item.id } });
  await db.inventoryStock.create({ data: { ingredientId: item.id, stockLocationId: LOCATION, quantity: stock } });
  return { variantId: product.variants[0].id, stockId: item.id };
}

async function openReturn(page: Page) {
  await page.goto("/caja/devolucion");
  await page.fill("#return-folio", saleFolio(saleId));
  await page.getByRole("button", { name: "Buscar" }).click();
  await expect(page.getByText(`Venta ${saleFolio(saleId)}`)).toBeVisible();
}

test.beforeAll(async () => {
  collar = await petProduct(COLLAR, 150, 3);
  correa = await petProduct(CORREA, 100, 2);
});

test("devolución en efectivo: regresa la pieza al inventario y sale de la caja", async ({ page }) => {
  await loginPin(page, PIN.ana);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await addProduct(page, COLLAR);
  await addProduct(page, COLLAR);
  await payExactCash(page);
  const sale = await db.sale.findFirstOrThrow({
    where: { items: { some: { productVariantId: collar.variantId } } },
    orderBy: { createdAt: "desc" },
  });
  saleId = sale.id;
  expect(await stockOf(collar.stockId)).toBe(1);

  // Folio que no existe: lo dice.
  await page.goto("/caja/devolucion");
  await page.fill("#return-folio", "ZZZZZZZZ");
  await page.getByRole("button", { name: "Buscar" }).click();
  await expect(page.getByText("No hay una venta con el folio ZZZZZZZZ")).toBeVisible();

  await openReturn(page);
  await page.getByRole("button", { name: `Agregar uno de ${COLLAR} (Única)` }).click();
  await expect(page.getByTestId("monto-devolucion")).toHaveText("$150.00");
  await page.getByRole("button", { name: "Efectivo", exact: true }).click();
  await page.fill("#return-reason", "No le quedó");
  // Un barista no autoriza devoluciones.
  await page.fill("#return-pin", PIN.luis);
  await page.getByRole("button", { name: "Registrar devolución de $150.00" }).click();
  await expect(page.getByText(/no puede autorizar devoluciones/)).toBeVisible();
  await page.fill("#return-pin", PIN.ana);
  await page.getByRole("button", { name: "Registrar devolución de $150.00" }).click();
  await expect(page.getByTestId("devolucion-lista")).toContainText("$150.00 en efectivo");

  expect(await stockOf(collar.stockId)).toBe(2);
  const saleReturn = await db.saleReturn.findFirstOrThrow({ where: { saleId }, include: { cashMovement: true } });
  expect(saleReturn.refundAmount.toNumber()).toBe(150);
  expect(saleReturn.cashMovement?.type).toBe("RETIRO");
  expect(saleReturn.cashMovement?.amount.toNumber()).toBe(150);
  expect((await db.sale.findUniqueOrThrow({ where: { id: saleId } })).status).toBe("COMPLETADA");
  // Bitácora: quién la autorizó y por cuánto.
  const audit = await db.auditLog.findFirstOrThrow({ where: { action: "ventas.devolucion", entityId: saleId } });
  expect(audit.summary).toContain("$150.00 (Efectivo)");
  expect(audit.actorId).toBeTruthy();
});

test("cambio con vale: la pieza dañada es merma y el vale se cobra en el POS", async ({ page }) => {
  await loginPin(page, PIN.ana);
  await openReturn(page);
  await expect(page.getByText("1 ya devuelta")).toBeVisible();
  await page.getByRole("button", { name: `Agregar uno de ${COLLAR} (Única)` }).click();
  await page.getByLabel(/Regresa al inventario/).uncheck();
  await page.fill("#return-reason", "Llegó roto, se cambia por otra cosa");
  await page.fill("#return-pin", PIN.ana);
  await page.getByRole("button", { name: "Registrar devolución de $150.00" }).click();
  voucherCode = (await page.getByTestId("codigo-vale").textContent())!.trim();
  expect(voucherCode).toMatch(/^VALE-[A-Z0-9]{6}$/);

  // Dañada: no vuelve al inventario, queda como merma.
  expect(await stockOf(collar.stockId)).toBe(2);
  expect(await db.inventoryMovement.count({ where: { ingredientId: collar.stockId, type: "MERMA" } })).toBe(1);
  const voucher = await db.voucher.findUniqueOrThrow({ where: { code: voucherCode } });
  expect(voucher.balance.toNumber()).toBe(150);
  // Ya no queda nada por devolver de esa venta.
  await openReturn(page);
  await expect(page.getByText("Ya devuelto")).toBeVisible();

  // El cambio: una correa de $100 pagada con el vale.
  await page.goto("/pos");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await addProduct(page, CORREA);
  await page.getByRole("button", { name: "Cobrar", exact: true }).click();
  await page.getByRole("button", { name: "¿Paga con un vale de saldo a favor?" }).click();
  await page.fill("#checkout-voucher", voucherCode.toLowerCase());
  await page.getByRole("button", { name: "Aplicar" }).click();
  await expect(page.getByTestId("vale-checkout")).toContainText("saldo $150.00");
  await page.getByRole("button", { name: "Cobrar $100.00 con el vale" }).click();
  await expect(page.locator("[data-receipt]").filter({ hasText: "Venta registrada" })).toBeVisible();

  expect((await db.voucher.findUniqueOrThrow({ where: { code: voucherCode } })).balance.toNumber()).toBe(50);
  const exchange = await db.sale.findFirstOrThrow({
    where: { items: { some: { productVariantId: correa.variantId } } },
    include: { payments: true },
  });
  expect(exchange.payments).toHaveLength(1);
  expect(exchange.payments[0].method).toBe("VALE");
  expect(exchange.payments[0].amount.toNumber()).toBe(100);
  expect(await stockOf(correa.stockId)).toBe(1);
});

test("anular la venta pagada con vale le regresa el saldo; la devuelta muestra su historial", async ({ page }) => {
  await loginPin(page, PIN.ana);
  const exchange = await db.sale.findFirstOrThrow({ where: { items: { some: { productVariantId: correa.variantId } } } });
  await page.goto("/caja");
  // La más reciente del turno es el cambio.
  await page.getByRole("button", { name: "Anular", exact: true }).first().click();
  await page.fill("#cancel-reason", "prueba e2e");
  await page.fill("#cancel-pin", PIN.ana);
  await page.getByRole("button", { name: "Anular venta" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  expect((await db.sale.findUniqueOrThrow({ where: { id: exchange.id } })).status).toBe("CANCELADA");
  expect(await db.auditLog.count({ where: { action: "ventas.anular", entityId: exchange.id } })).toBe(1);
  expect((await db.voucher.findUniqueOrThrow({ where: { code: voucherCode } })).balance.toNumber()).toBe(150);

  // La venta original (con devoluciones) ya no se ofrece anular: se ve su
  // historial de devoluciones.
  await loginAdmin(page);
  await page.goto(`/ventas/${saleId}`);
  await expect(page.getByTestId("devoluciones-venta")).toContainText("(merma)");
  await expect(page.getByTestId("devoluciones-venta")).toContainText(voucherCode);
  await expect(page.getByRole("button", { name: "Anular venta" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Devolución o cambio" })).toBeVisible();
});
