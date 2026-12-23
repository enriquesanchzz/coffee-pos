import { expect, test, type Page } from "@playwright/test";
import { addProduct, db, expectSaleRegistered, loginPin, PIN, stockOf } from "./helpers";
import { PUBLIC_PORT } from "../playwright.config";

// Apartados (lib/layaways.ts): se hacen en la caja con "Apartar", se abonan
// en Apartados y se entregan cobrándolos en caja; cancelar deja saldo a favor.
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const BRANCH = "branch-principal";
const LOCATION = "stock-branch-principal";
const COLLAR = `Collar Apartado ${STAMP}`;
const CORREA = `Correa Apartado ${STAMP}`;

test.describe.configure({ mode: "serial" });

let collar: { variantId: string; stockId: string };
let correa: { variantId: string; stockId: string };
let customer: { id: string; name: string };
let folio = "";

async function petProduct(name: string, price: number, stock: number) {
  const category = await db.productCategory.upsert({
    where: { name: `Apartados ${STAMP}` },
    update: {},
    create: { name: `Apartados ${STAMP}`, businessUnit: "PET_SHOP" },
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

async function freshPos(page: Page) {
  await loginPin(page, PIN.ana);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
}

async function pickCustomer(page: Page) {
  const combobox = page.locator("#customer");
  await combobox.fill(customer.name);
  await expect(page.getByRole("option", { name: new RegExp(`^${customer.name}`) })).toBeVisible();
  await combobox.press("Enter");
  await expect(page.getByText(`Cliente: ${customer.name}`)).toBeVisible();
}

async function apartar(page: Page, amount: string, method = "Efectivo") {
  const form = page.getByTestId("apartar-form");
  if (!(await form.isVisible())) await page.getByRole("button", { name: "Apartar", exact: true }).click();
  await form.getByLabel("Primer abono").fill(amount);
  await form.getByRole("button", { name: method, exact: true }).click();
  await form.getByRole("button", { name: "Apartar", exact: true }).click();
}

test.beforeAll(async () => {
  collar = await petProduct(COLLAR, 500, 2);
  correa = await petProduct(CORREA, 200, 1);
  customer = await db.customer.create({ data: { name: `Cliente Apartado ${STAMP}`, phone: `55${STAMP}` }, select: { id: true, name: true } });
});

test("apartar desde la caja: primer abono mínimo, piezas reservadas y efectivo a la caja", async ({ page, request }) => {
  await freshPos(page);
  await addProduct(page, COLLAR);
  await addProduct(page, COLLAR);
  await pickCustomer(page);

  await apartar(page, "50");
  await expect(page.getByTestId("apartar-form").getByRole("alert")).toContainText("El primer abono es de al menos $100.00");
  await apartar(page, "200");
  await expect(page.getByText(/Apartado APT-\d+ listo\. Resta \$800\.00/)).toBeVisible();

  const order = await db.onlineOrder.findFirstOrThrow({
    where: { kind: "APARTADO", customerId: customer.id },
    include: { voucher: true, layawayPayments: { include: { cashMovement: true } } },
  });
  folio = order.folio;
  expect(order.status).toBe("NUEVO");
  expect(order.subtotal.toNumber()).toBe(1000);
  expect(order.voucher?.balance.toNumber()).toBe(200);
  expect(order.layawayPayments[0].cashMovement?.type).toBe("INGRESO");
  expect(order.layawayPayments[0].cashMovement?.amount.toNumber()).toBe(200);
  expect(order.dueAt!.getTime() - order.createdAt.getTime()).toBeGreaterThan(29 * 24 * 3_600_000);

  // La tienda en línea ya no las ofrece.
  const res = await request.get(`http://127.0.0.1:${PUBLIC_PORT}/api/tienda/carrito?ids=${collar.variantId}`);
  const { variants } = (await res.json()) as { variants: { id: string; available: number }[] };
  expect(variants.find((v) => v.id === collar.variantId)?.available).toBe(0);
  // El vale de los abonos no se puede usar en otra venta.
  await addProduct(page, CORREA);
  await page.getByRole("button", { name: "Cobrar" }).click();
  await page.getByRole("button", { name: "¿Paga con un vale de saldo a favor?" }).click();
  await page.getByLabel("Código del vale").fill(order.voucher!.code);
  await page.getByTestId("vale-checkout").getByRole("button", { name: "Aplicar" }).click();
  await expect(page.getByTestId("vale-checkout")).toContainText(`guarda los abonos del apartado ${folio}`);
});

test("abonar en Apartados; Pedidos en línea no lo muestra", async ({ page }) => {
  await loginPin(page, PIN.ana);
  await page.goto("/apartados");
  const card = page.getByTestId(`apartado-${folio}`);
  await expect(card).toContainText(COLLAR);
  await card.getByRole("button", { name: "Abonar" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Monto del abono").fill("300");
  await dialog.getByRole("button", { name: "Tarjeta", exact: true }).click();
  await dialog.getByRole("button", { name: "Guardar abono" }).click();
  await expect(page.getByText("Abono guardado. Resta $500.00.")).toBeVisible();
  await expect(card.getByTestId("resta")).toHaveText("$500.00");
  const payments = await db.layawayPayment.findMany({ where: { order: { folio } }, orderBy: { createdAt: "asc" } });
  expect(payments.map((p) => [p.method, p.amount.toNumber(), p.cashMovementId === null])).toEqual([
    ["EFECTIVO", 200, false],
    ["TARJETA", 300, true],
  ]);

  await page.goto("/pedidos");
  await expect(page.getByText(folio)).toHaveCount(0);
});

test("entregar: lo abonado paga y en caja se cobra lo que falta", async ({ page }) => {
  await loginPin(page, PIN.ana);
  await page.evaluate(() => localStorage.clear());
  await page.goto("/apartados");
  const before = await stockOf(collar.stockId);
  await page.getByTestId(`apartado-${folio}`).getByRole("link", { name: "Liquidar y entregar" }).click();
  await expect(page.getByText(`Apartado ${folio} cargado`)).toBeVisible();
  await page.getByRole("button", { name: "Cobrar" }).click();
  await expect(page.getByTestId("vale-checkout")).toContainText(`Abonos del apartado ${folio}: paga $500.00`);
  await page.getByRole("button", { name: "Exacto" }).click();
  await page.getByRole("button", { name: /^Cobrar \$500\.00/ }).click();
  await expectSaleRegistered(page);

  const order = await db.onlineOrder.findFirstOrThrow({ where: { folio }, include: { voucher: true, sale: { include: { payments: true } } } });
  expect(order.status).toBe("ENTREGADO");
  expect(order.voucher?.balance.toNumber()).toBe(0);
  expect(order.sale?.total.toNumber()).toBe(1000);
  expect(order.sale?.payments.map((p) => [p.method, p.amount.toNumber()]).sort()).toEqual([
    ["EFECTIVO", 500],
    ["VALE", 500],
  ]);
  expect(await stockOf(collar.stockId)).toBe(before - 2);
});

test("cancelar: las piezas vuelven a la venta y lo abonado queda como saldo a favor", async ({ page }) => {
  await freshPos(page);
  await addProduct(page, CORREA);
  await pickCustomer(page);
  await apartar(page, "50", "Transferencia");
  await expect(page.getByText(/Apartado APT-\d+ listo\. Resta \$150\.00/)).toBeVisible();
  const order = await db.onlineOrder.findFirstOrThrow({
    where: { kind: "APARTADO", customerId: customer.id, status: "NUEVO" },
    include: { voucher: true },
  });

  await page.goto("/apartados");
  const card = page.getByTestId(`apartado-${order.folio}`);
  await card.getByRole("button", { name: "Cancelar" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Motivo").fill("Ya no lo quiso");
  await dialog.getByRole("button", { name: "Cancelar apartado" }).click();
  await expect(page.getByText(`$50.00 quedan como saldo a favor en el vale ${order.voucher!.code}`)).toBeVisible();
  const after = await db.onlineOrder.findUniqueOrThrow({ where: { id: order.id }, include: { voucher: true } });
  expect(after.status).toBe("CANCELADO");
  expect(after.voucher?.balance.toNumber()).toBe(50);
  expect(after.voucher?.customerId).toBe(customer.id);

  await page.goto("/apartados?estado=cerrados");
  await expect(page.getByTestId(`apartado-${order.folio}`)).toContainText("Saldo a favor de $50.00");
  expect(await stockOf(correa.stockId)).toBe(1);
});
