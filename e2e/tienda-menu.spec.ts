import { devices, expect, test } from "@playwright/test";
import { db } from "./helpers";
import { PUBLIC_PORT } from "../playwright.config";

// Tienda en el celular (15/12/2026): menú ☰ en el encabezado, fotos que no
// ensanchan la página con nombres largos y "Volver" en la tarjeta.
const PUBLIC = `http://127.0.0.1:${PUBLIC_PORT}`;
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const CATEGORY = `Collares E2E ${STAMP}`;
const NAME = `Camisa Casual a Cuadros Rojos y Blancos con Bolsillo ${STAMP}`;

test.use({ ...devices["iPhone 13"], defaultBrowserType: undefined });
test.describe.configure({ mode: "serial" });

let productId = "";

test.beforeAll(async () => {
  const category = await db.productCategory.create({ data: { name: CATEGORY, businessUnit: "PET_SHOP" } });
  const stockCategory = await db.ingredientCategory.upsert({ where: { name: "Pet Shop" }, update: {}, create: { name: "Pet Shop" } });
  const product = await db.product.create({
    data: {
      name: NAME,
      categoryId: category.id,
      type: "REVENTA_DIRECTA",
      isPerishable: false,
      variants: { create: [{ name: "Única", price: 65 }] },
      branchProducts: { create: { branchId: "branch-principal" } },
    },
    include: { variants: true },
  });
  const item = await db.ingredient.create({
    data: { name: `${NAME} — Única`, categoryId: stockCategory.id, kind: "ATOMICO", baseUnit: "PIEZA", purchaseUnit: "PIEZA" },
  });
  await db.productVariant.update({ where: { id: product.variants[0].id }, data: { stockItemId: item.id } });
  await db.inventoryStock.create({ data: { ingredientId: item.id, stockLocationId: "stock-branch-principal", quantity: 3 } });
  await db.branch.updateMany({ data: { onlineStoreEnabled: true } });
  productId = product.id;
});

test.afterAll(async () => {
  await db.product.updateMany({ where: { name: NAME }, data: { isActive: false } });
  await db.branch.updateMany({ data: { onlineStoreEnabled: false } });
});

test("detalle con nombre largo: la página no se ensancha y el encabezado se ve", async ({ page }) => {
  await page.goto(`${PUBLIC}/tienda/producto/${productId}`);
  await expect(page.getByRole("heading", { level: 1, name: NAME })).toBeVisible();
  const { scroll, client } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect(scroll).toBeLessThanOrEqual(client);
  await expect(page.getByRole("button", { name: "Menú" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Seguir viendo" })).toBeVisible();
});

test("el menú lleva a una categoría, al carrito y a la tarjeta, y se cierra", async ({ page }) => {
  await page.goto(`${PUBLIC}/tienda`);
  await page.getByRole("button", { name: "Menú" }).click();
  const menu = page.getByRole("dialog", { name: "Menú" });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("link", { name: "Mi carrito" })).toHaveAttribute("href", "/tienda/carrito");
  await expect(menu.getByRole("link", { name: "Mi tarjeta", exact: true })).toBeVisible();
  await expect(menu.getByRole("link", { name: "Aviso de privacidad" })).toBeVisible();

  // Escape cierra.
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();

  // Sección estando ya en la tienda ("Collares…" cae en Paseo): filtra sin
  // recargar y cierra el menú.
  await page.getByRole("button", { name: "Menú" }).click();
  await menu.getByRole("link", { name: "Paseo", exact: true }).click();
  await expect(menu).toBeHidden();
  await expect(page).toHaveURL(/categoria=paseo/);
  await expect(page.getByRole("group", { name: "Categoría" }).getByRole("button", { name: "Paseo" })).toHaveAttribute(
    "aria-pressed",
    "true"
  );
  await expect(page.getByRole("link", { name: new RegExp(NAME) }).first()).toBeVisible();
});

test("la tarjeta de lealtad tiene Volver", async ({ page }) => {
  const card = await db.loyaltyCard.findFirstOrThrow({ where: { code: { not: null } } });
  // Abierta directo (link de WhatsApp, pantalla de inicio): Volver lleva a
  // la tienda, no a la página anterior de fuera del sitio.
  await page.goto(`${PUBLIC}/privacidad`);
  await page.goto(`${PUBLIC}/lealtad/${card.code}`);
  await page.getByRole("button", { name: "Volver" }).click();
  await page.waitForURL(/\/tienda$/);

  // Desde la tienda (con "Mi tarjeta" del encabezado): regresa a donde estaba.
  await page.goto(`${PUBLIC}/tienda?categoria=${encodeURIComponent(CATEGORY)}`);
  await page.getByRole("navigation", { name: "Tienda" }).getByRole("link", { name: "Mi tarjeta" }).click();
  await page.waitForURL(/\/lealtad\//);
  await page.getByRole("button", { name: "Volver" }).click();
  await page.waitForURL(/\/tienda\?categoria=/);
  await expect(page.getByRole("link", { name: new RegExp(NAME) }).first()).toBeVisible();
});
