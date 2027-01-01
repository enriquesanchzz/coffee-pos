import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { addProduct, db, expectSaleRegistered, loginAdmin, loginPin, PIN, stockOf, openLayaway } from "./helpers";
import { PUBLIC_PORT } from "../playwright.config";

// Apartados (lib/layaways.ts): se hacen en la caja con "Apartar", se abonan
// en Apartados y se entregan cobrándolos en caja; cancelar deja saldo a favor.
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const BRANCH = "branch-principal";
const LOCATION = "stock-branch-principal";
const COLLAR = `Collar Apartado ${STAMP}`;
const CORREA = `Correa Apartado ${STAMP}`;
const ARENERO = `Arenero Apartado ${STAMP}`;

test.describe.configure({ mode: "serial" });

let collar: { variantId: string; stockId: string };
let correa: { variantId: string; stockId: string };
let customer: { id: string; name: string };
let daysBefore = 30;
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

const panel = (page: Page) => page.getByTestId("panel-apartar");
const confirmButton = (page: Page, amount: string) => page.getByRole("button", { name: `Apartar con $${amount}`, exact: true });

async function apartar(page: Page, amount: string, method = "Efectivo") {
  await page.getByRole("button", { name: "Apartar", exact: true }).click();
  await panel(page).getByRole("button", { name: method, exact: true }).click();
  for (const digit of amount) await panel(page).getByRole("button", { name: digit, exact: true }).click();
  await confirmButton(page, `${amount}.00`).click();
  await expect(page.getByRole("region", { name: "Apartado registrado" })).toBeVisible();
}

test.beforeAll(async () => {
  collar = await petProduct(COLLAR, 500, 2);
  correa = await petProduct(CORREA, 200, 1);
  await petProduct(ARENERO, 419, 1);
  daysBefore = (await db.branch.findUniqueOrThrow({ where: { id: BRANCH } })).layawayDays;
  customer = await db.customer.create({ data: { name: `Cliente Apartado ${STAMP}`, phone: `55${STAMP}` }, select: { id: true, name: true } });
});

test.afterAll(async () => {
  await db.branch.update({ where: { id: BRANCH }, data: { layawayDays: daysBefore } });
  // El apartado que queda abierto se contaría como pedido nuevo en otras pruebas.
  await db.onlineOrder.updateMany({
    where: { kind: "APARTADO", customerId: customer.id, status: "NUEVO" },
    data: { status: "CANCELADO", cancelReason: "e2e", closedAt: new Date() },
  });
});

test("apartar desde la caja: anticipo mínimo, piezas reservadas y efectivo a la caja", async ({ page, request }) => {
  await freshPos(page);
  await addProduct(page, COLLAR);
  await addProduct(page, COLLAR);
  // Sin cliente no se aparta: lo pide junto al campo.
  await page.getByRole("button", { name: "Apartar", exact: true }).click();
  await expect(page.getByText("Para apartar, busca o crea al cliente.")).toBeVisible();
  await expect(panel(page)).toHaveCount(0);
  await pickCustomer(page);

  await page.getByRole("button", { name: "Apartar", exact: true }).click();
  await expect(page.getByRole("button", { name: "El anticipo mínimo es $100.00" })).toBeDisabled();
  await panel(page).getByLabel("Anticipo", { exact: true }).fill("99.99");
  await expect(page.getByRole("button", { name: "El anticipo mínimo es $100.00" })).toBeDisabled();
  await panel(page).getByLabel("Anticipo", { exact: true }).fill("1000");
  await expect(page.getByRole("button", { name: "Cubre el total: mejor cóbralo" })).toBeDisabled();
  await panel(page).getByRole("button", { name: "10%" }).click();
  await expect(confirmButton(page, "100.00")).toBeEnabled();
  await panel(page).getByRole("button", { name: "20%" }).click();
  await expect(panel(page).getByTestId("saldo-pendiente")).toHaveText("$800.00");
  // Enter (lo manda el lector de códigos) no registra nada.
  await panel(page).getByLabel("Anticipo", { exact: true }).press("Enter");
  await expect(panel(page)).toBeVisible();
  await confirmButton(page, "200.00").click();
  await expect(page.getByRole("region", { name: "Apartado registrado" })).toBeVisible();
  await expect(page.getByTestId("anticipo-cobrado")).toHaveText("$200.00");
  await expect(page.getByTestId("numero-grande")).toHaveText("$800.00");
  await expect(page.getByText(`${customer.name} · Total del apartado $1,000.00`)).toBeVisible();
  await expect(page.getByRole("link", { name: "Enviar por WhatsApp" })).toHaveAttribute("href", new RegExp(`^https://wa\\.me/52${"55" + STAMP}\\?text=Tu%20apartado`));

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
  expect(Math.round((order.dueAt!.getTime() - order.createdAt.getTime()) / 86_400_000)).toBe(daysBefore);
  await expect(page.getByTestId("folio-apartado")).toContainText(folio);
  const [ticket] = await Promise.all([page.waitForEvent("popup"), page.getByRole("link", { name: "Imprimir ticket" }).click()]);
  await expect(ticket.getByText(`Apartado ${folio}`)).toBeVisible();
  await expect(ticket.getByText("Saldo pendiente").locator("..")).toContainText("$800.00");
  await ticket.close();
  await page.getByRole("button", { name: "Nueva venta" }).click();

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
  await expect(page.getByTestId(`apartado-${folio}`)).toContainText(COLLAR);
  const card = await openLayaway(page, folio);
  await card.getByRole("button", { name: "Abonar" }).click();
  const dialog = page.getByRole("dialog");
  // No acepta más de lo que falta.
  await dialog.getByLabel("Abono", { exact: true }).fill("800.01");
  await expect(dialog.getByRole("button", { name: "Le faltan $800.00" })).toBeDisabled();
  await dialog.getByRole("button", { name: "Mitad" }).click();
  await expect(dialog.getByTestId("queda")).toHaveText("$400.00");
  // La primera tecla reemplaza el monto de "Mitad".
  for (const key of ["3", "0", "0"]) await dialog.getByRole("button", { name: key, exact: true }).click();
  await expect(dialog.getByTestId("queda")).toHaveText("$500.00");
  await dialog.getByRole("button", { name: "Tarjeta", exact: true }).click();
  await dialog.getByRole("button", { name: "Abonar $300.00" }).click();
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
  await (await openLayaway(page, folio)).getByRole("link", { name: "Liquidar y entregar" }).click();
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
  await expect(page.getByTestId("numero-grande")).toHaveText("$150.00");
  const order = await db.onlineOrder.findFirstOrThrow({
    where: { kind: "APARTADO", customerId: customer.id, status: "NUEVO" },
    include: { voucher: true },
  });

  await page.goto("/apartados");
  const card = await openLayaway(page, order.folio);
  await expect(card.getByRole("link", { name: "Escribirle por WhatsApp" })).toHaveAttribute("href", new RegExp(`^https://wa\\.me/52${"55" + STAMP}\\?text=`));
  await card.getByRole("button", { name: "Cancelar apartado" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Motivo").fill("Ya no lo quiso");
  await dialog.getByRole("button", { name: "Cancelar apartado" }).click();
  await expect(page.getByText(`$50.00 quedan como saldo a favor en el vale ${order.voucher!.code}`)).toBeVisible();
  const after = await db.onlineOrder.findUniqueOrThrow({ where: { id: order.id }, include: { voucher: true } });
  expect(after.status).toBe("CANCELADO");
  expect(after.voucher?.balance.toNumber()).toBe(50);
  expect(after.voucher?.customerId).toBe(customer.id);

  await page.goto("/apartados?estado=cerrados");
  await expect(await openLayaway(page, order.folio)).toContainText("Saldo a favor de $50.00");
  expect(await stockOf(correa.stockId)).toBe(1);
});

test("cuenta mixta: solo se aparta Pet Shop, con el plazo de Configuración, y la cafetería sigue en la cuenta", async ({ page }) => {
  await loginAdmin(page);
  await page.goto("/configuracion/caja");
  const days = page.getByLabel("Plazo para liquidar un apartado (días)");
  await days.fill("15");
  await page.locator("form, section, div").filter({ has: days }).getByRole("button", { name: "Guardar", exact: true }).first().click();
  await expect.poll(async () => (await db.branch.findUniqueOrThrow({ where: { id: BRANCH } })).layawayDays).toBe(15);

  await page.setViewportSize({ width: 1180, height: 820 });
  await freshPos(page);
  await addProduct(page, "Espresso");
  // Solo cafetería: no hay nada que apartar.
  await expect(page.getByRole("button", { name: "Apartar", exact: true })).toHaveCount(0);
  const coffee = (await page.getByTestId("total-cuenta").innerText()).trim();
  await addProduct(page, ARENERO);
  await pickCustomer(page);
  await page.getByRole("button", { name: "Apartar", exact: true }).click();
  await expect(page.getByTestId("linea-cuenta")).toHaveCount(1);
  await expect(page.getByTestId("se-queda")).toContainText(coffee);
  await expect(panel(page).getByTestId("fecha-limite")).toContainText("a 15 días");
  // El 10% captura el mínimo exacto, con centavos.
  await panel(page).getByRole("button", { name: "10%" }).click();
  await expect(panel(page).getByTestId("saldo-pendiente")).toHaveText("$377.10");
  const axe = await new AxeBuilder({ page }).include('[data-testid="panel-apartar"]').analyze();
  expect(axe.violations).toEqual([]);
  await confirmButton(page, "41.90").click();
  await expect(page.getByTestId("numero-grande")).toHaveText("$377.10");

  const order = await db.onlineOrder.findFirstOrThrow({
    where: { kind: "APARTADO", customerId: customer.id, status: "NUEVO" },
    include: { items: true },
  });
  expect(order.items.map((i) => i.productName)).toEqual([ARENERO]);
  expect(Math.round((order.dueAt!.getTime() - order.createdAt.getTime()) / 86_400_000)).toBe(15);

  await page.getByRole("button", { name: `Seguir con cafetería · ${coffee}` }).click();
  await expect(page.getByTestId("linea-cuenta")).toHaveCount(1);
  await expect(page.getByTestId("linea-cuenta")).toContainText("Espresso");
  await expect(page.getByText(`Cliente: ${customer.name}`)).toBeVisible();
  await page.getByRole("button", { name: "Cobrar", exact: true }).click();
  await page.getByRole("button", { name: "Exacto" }).click();
  await page.getByRole("button", { name: /^Cobrar \$.* en efectivo/ }).click();
  await expectSaleRegistered(page);
});

test("celular: apartar cabe en 390 px y Atrás regresa a la cuenta", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await freshPos(page);
  await addProduct(page, CORREA);
  await page.getByRole("button", { name: /^Ver cuenta/ }).click();
  await pickCustomer(page);
  await page.getByRole("button", { name: "Apartar", exact: true }).click();
  await panel(page).getByRole("button", { name: "50%" }).click();
  await expect(confirmButton(page, "100.00")).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await panel(page).getByRole("button", { name: "Atrás" }).click();
  await expect(panel(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Cobrar", exact: true })).toBeVisible();
});
