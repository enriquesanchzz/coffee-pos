import { expect, test } from "@playwright/test";
import { addProduct, db, expectSaleRegistered, loginAdmin, loginPin, PIN } from "./helpers";
import { PUBLIC_PORT } from "../playwright.config";

// Precio promocional por variante (lib/promo-price-shared.ts): se captura en
// la variante, la tienda tacha el normal y la caja cobra el promocional.
const PUBLIC = `http://127.0.0.1:${PUBLIC_PORT}`;
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const BRANCH = "branch-principal";
const LOCATION = "stock-branch-principal";
const NAME = `Cama Promo ${STAMP}`;

test.describe.configure({ mode: "serial" });

let variantId = "";
let productId = "";
let storeOpen = false;

test.beforeAll(async () => {
  storeOpen = (await db.branch.findUniqueOrThrow({ where: { id: BRANCH } })).onlineStoreEnabled;
  await db.branch.update({ where: { id: BRANCH }, data: { onlineStoreEnabled: true } });
  const category = await db.productCategory.create({ data: { name: `Promo ${STAMP}`, businessUnit: "PET_SHOP" } });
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
  productId = product.id;
  variantId = product.variants[0].id;
  const stockCategory = await db.ingredientCategory.upsert({ where: { name: "Pet Shop" }, update: {}, create: { name: "Pet Shop" } });
  const item = await db.ingredient.create({
    data: { name: `${NAME} — Única`, categoryId: stockCategory.id, kind: "ATOMICO", baseUnit: "PIEZA", purchaseUnit: "PIEZA" },
  });
  await db.productVariant.update({ where: { id: variantId }, data: { stockItemId: item.id } });
  await db.inventoryStock.create({ data: { ingredientId: item.id, stockLocationId: LOCATION, quantity: 20 } });
});

test.afterAll(async () => {
  await db.product.updateMany({ where: { id: productId }, data: { isActive: false, showOnline: false } });
  await db.branch.update({ where: { id: BRANCH }, data: { onlineStoreEnabled: storeOpen } });
});

test("se captura en la variante: debe ser menor al normal y lleva fechas", async ({ page }) => {
  await loginAdmin(page);
  await page.goto("/productos");
  await page.getByRole("button", { name: "Pet Shop", exact: true }).click();
  await page.getByLabel("Buscar producto").fill(NAME);
  await page.getByText(NAME).first().click();
  await page.getByRole("button", { name: "Abrir Única" }).click();

  const card = page.getByTestId("promo-card");
  await card.getByLabel("Precio promocional").fill("120");
  await card.getByRole("button", { name: "Guardar promoción" }).click();
  await expect(card.getByText("El precio promocional debe ser menor al precio normal.")).toBeVisible();

  await card.getByLabel("Precio promocional").fill("79");
  await card.getByRole("button", { name: "Guardar promoción" }).click();
  await expect(page.getByText("Precio promocional guardado.")).toBeVisible();
  await expect(card.getByText("Vigente")).toBeVisible();
  const v = await db.productVariant.findUniqueOrThrow({ where: { id: variantId } });
  expect(v.promoPrice?.toNumber()).toBe(79);
  expect(v.price.toNumber()).toBe(100);
});

test("la tienda tacha el normal y cobra el promocional", async ({ page }) => {
  await page.goto(`${PUBLIC}/tienda/producto/${productId}`);
  await expect(page.locator("s").filter({ hasText: "$100" }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Lo quiero · $79" })).toBeVisible();
  await page.goto(`${PUBLIC}/tienda?q=${encodeURIComponent(NAME)}`);
  const card = page.getByTestId("tarjeta-producto").filter({ hasText: NAME });
  await expect(card.locator("s")).toHaveText(/\$100$/);
  await expect(card).toContainText("$79");
});

test("la caja cobra el promocional", async ({ page }) => {
  await loginPin(page, PIN.ana);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByLabel("Buscar en todo el menú").fill(NAME);
  const tile = page.getByTestId("tarjeta-pos").filter({ hasText: NAME }).first();
  await expect(tile).toContainText("Promo");
  await page.getByLabel("Buscar en todo el menú").fill("");
  await addProduct(page, NAME);
  await page.getByRole("button", { name: "Cobrar" }).click();
  await page.getByRole("button", { name: "Exacto" }).click();
  await page.getByRole("button", { name: /^(Cobrar \$|Faltan \$|Calculando…|Cobrando…)/ }).click();
  await expectSaleRegistered(page);
  const line = await db.saleItem.findFirstOrThrow({ where: { productVariantId: variantId }, orderBy: { sale: { createdAt: "desc" } } });
  expect(line.unitPrice.toNumber()).toBe(79);
});

test("fuera de fechas vuelve al precio normal", async ({ page }) => {
  await db.productVariant.update({ where: { id: variantId }, data: { promoEndsAt: new Date(Date.now() - 60_000) } });
  await page.goto(`${PUBLIC}/tienda/producto/${productId}`);
  await expect(page.getByRole("button", { name: "Lo quiero · $100" })).toBeVisible();
  await expect(page.locator("s").filter({ hasText: "$100" })).toHaveCount(0);
});
