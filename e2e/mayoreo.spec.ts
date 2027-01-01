import { expect, test, type Page } from "@playwright/test";
import { addProduct, db, expectSaleRegistered, loginAdmin, loginPin, PIN } from "./helpers";

// Mayoreo (lib/wholesale-shared.ts): precio por pieza desde una cantidad, o
// siempre para clientes mayoristas.
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const BRANCH = "branch-principal";
const LOCATION = "stock-branch-principal";
const NAME = `Croqueta Mayoreo ${STAMP}`;
const CLIENT = `Veterinaria Mayoreo ${STAMP}`;

test.describe.configure({ mode: "serial" });

let variantId = "";
let customerId = "";

test.beforeAll(async () => {
  const category = await db.productCategory.upsert({
    where: { name: `Mayoreo ${STAMP}` },
    update: {},
    create: { name: `Mayoreo ${STAMP}`, businessUnit: "PET_SHOP" },
  });
  const product = await db.product.create({
    data: {
      name: NAME,
      categoryId: category.id,
      type: "REVENTA_DIRECTA",
      isPerishable: false,
      variants: { create: [{ name: "Única", price: 100 }] },
      branchProducts: { create: { branchId: BRANCH } },
    },
    include: { variants: true },
  });
  variantId = product.variants[0].id;
  const stockCategory = await db.ingredientCategory.upsert({ where: { name: "Pet Shop" }, update: {}, create: { name: "Pet Shop" } });
  const item = await db.ingredient.create({
    data: { name: `${NAME} — Única`, categoryId: stockCategory.id, kind: "ATOMICO", baseUnit: "PIEZA", purchaseUnit: "PIEZA" },
  });
  await db.productVariant.update({ where: { id: variantId }, data: { stockItemId: item.id } });
  await db.inventoryStock.create({ data: { ingredientId: item.id, stockLocationId: LOCATION, quantity: 50 } });
  customerId = (await db.customer.create({ data: { name: CLIENT } })).id;
});

async function freshPos(page: Page) {
  await loginPin(page, PIN.ana);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
}

async function checkout(page: Page) {
  await page.getByRole("button", { name: "Cobrar" }).click();
  await page.getByRole("button", { name: "Exacto" }).click();
}

async function pay(page: Page) {
  await page.getByRole("button", { name: /^(Cobrar \$|Faltan \$|Calculando…|Cobrando…)/ }).click();
  await expectSaleRegistered(page);
}

async function lastSaleLine() {
  return db.saleItem.findFirstOrThrow({ where: { productVariantId: variantId }, orderBy: { sale: { createdAt: "desc" } }, include: { sale: true } });
}

test("se captura en el producto y valida lo que se escribe", async ({ page }) => {
  await loginAdmin(page);
  await page.goto("/productos");
  await page.getByRole("button", { name: "Pet Shop", exact: true }).click();
  await page.getByLabel("Buscar producto").fill(NAME);
  await page.getByText(NAME).first().click();
  await page.getByRole("button", { name: "Abrir Única" }).click();

  const card = page.getByTestId("wholesale-card");
  await card.getByLabel("Precio de mayoreo").fill("120");
  await card.getByRole("button", { name: "Guardar mayoreo" }).click();
  await expect(card.getByText("El precio de mayoreo debe ser menor al precio normal.")).toBeVisible();

  await card.getByLabel("Precio de mayoreo").fill("80");
  await card.getByLabel("Desde (piezas)").fill("5");
  await card.getByRole("button", { name: "Guardar mayoreo" }).click();
  await expect(page.getByText("Precio de mayoreo guardado.")).toBeVisible();
  await expect(card).toContainText("Ahora: Mayoreo $80.00 desde 5 pzas");
  const v = await db.productVariant.findUniqueOrThrow({ where: { id: variantId } });
  expect(v.wholesalePrice?.toNumber()).toBe(80);
  expect(v.wholesaleMinQty).toBe(5);
  expect(await db.auditLog.count({ where: { action: "catalogo.mayoreo", entityId: variantId } })).toBe(1);
});

test("en caja: 4 piezas a precio normal, 5 a precio de mayoreo", async ({ page }) => {
  await freshPos(page);
  for (let i = 0; i < 4; i++) await addProduct(page, NAME);
  await checkout(page);
  await expect(page.getByText(/Precio de mayoreo/)).toHaveCount(0);
  await page.keyboard.press("Escape");

  await addProduct(page, NAME);
  await checkout(page);
  await expect(page.getByText(/Precio de mayoreo/).first()).toBeVisible();
  await pay(page);

  const line = await lastSaleLine();
  expect(line.quantity).toBe(5);
  expect(line.isWholesale).toBe(true);
  expect(line.unitPrice.toNumber()).toBe(100);
  expect(line.lineTotal.toNumber()).toBe(400);
  expect(line.sale.total.toNumber()).toBe(400);
});

test("un cliente mayorista paga mayoreo aunque lleve una pieza", async ({ page }) => {
  await loginAdmin(page);
  await page.goto(`/clientes/${customerId}`);
  await page.getByText("Etiquetas y mayoreo", { exact: true }).click();
  await page.getByLabel("Cliente mayorista").check();
  await expect(page.getByText("Ahora es cliente mayorista.")).toBeVisible();
  await expect.poll(async () => (await db.customer.findUniqueOrThrow({ where: { id: customerId } })).isWholesale).toBe(true);
  await expect(page.getByRole("complementary", { name: "Ficha del cliente" }).getByText(/· Mayorista$|^Mayorista$/)).toBeVisible();

  await freshPos(page);
  await page.getByRole("button", { name: "Para llevar" }).click();
  const combobox = page.locator("#customer");
  await combobox.fill(CLIENT);
  await expect(page.getByRole("option", { name: new RegExp(`^${CLIENT}`) })).toBeVisible();
  await combobox.press("Enter");
  await expect(page.getByTestId("chip-mayorista")).toBeVisible();

  await addProduct(page, NAME);
  await checkout(page);
  await expect(page.getByText(/Precio de mayoreo/).first()).toBeVisible();
  await pay(page);

  const line = await lastSaleLine();
  expect(line.quantity).toBe(1);
  expect(line.isWholesale).toBe(true);
  expect(line.lineTotal.toNumber()).toBe(80);
  expect(line.sale.customerId).toBe(customerId);
});
