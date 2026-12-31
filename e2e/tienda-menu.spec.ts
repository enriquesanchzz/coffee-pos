import { devices, expect, test } from "@playwright/test";
import { db } from "./helpers";
import { PUBLIC_PORT } from "../playwright.config";

// Tienda en el celular (15/12/2026): barra de abajo, fotos que no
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
  // En producto no hay barra de abajo: el carrito sigue arriba.
  await expect(page.getByRole("navigation", { name: "Principal" })).toHaveCount(0);
  await expect(page.getByTestId("pildora-carrito")).toBeVisible();
  await expect(page.getByRole("button", { name: "Seguir viendo" })).toBeVisible();
});

test("la barra de abajo lleva a Buscar, a una categoría, al carrito y a la tarjeta", async ({ page }) => {
  await page.goto(`${PUBLIC}/tienda`);
  const bar = page.getByRole("navigation", { name: "Principal" });
  await expect(bar.getByRole("link")).toHaveCount(5);
  await expect(bar.getByRole("link", { name: "Tienda" })).toHaveAttribute("aria-current", "page");
  await expect(bar.getByRole("link", { name: "Carrito" })).toHaveAttribute("href", "/tienda/carrito");
  await expect(bar.getByRole("link", { name: "Mi tarjeta" })).toBeVisible();
  await expect(page.locator("footer").getByRole("link", { name: "Privacidad" })).toBeVisible();
  // Queda pegada abajo de la pantalla.
  const box = (await bar.boundingBox())!;
  expect(Math.round(box.y + box.height)).toBe(page.viewportSize()!.height);

  await bar.getByRole("link", { name: "Favoritos" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Tus favoritos" })).toBeVisible();
  await expect(bar.getByRole("link", { name: "Favoritos" })).toHaveAttribute("aria-current", "page");
  await bar.getByRole("link", { name: "Buscar" }).click();
  await expect(page.getByRole("searchbox", { name: "Buscar productos" })).toBeVisible();

  // Categoría estando ya en la tienda: filtra sin recargar.
  await page.getByRole("region", { name: "Categorías" }).getByRole("link", { name: CATEGORY }).click();
  await expect(page).toHaveURL(/categoria=/);
  await expect(page.getByRole("heading", { level: 1, name: CATEGORY })).toBeVisible();
  await expect(page.getByRole("group", { name: "Colecciones y categorías" }).getByRole("button", { name: CATEGORY })).toHaveAttribute(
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

  // Desde la tienda (con "Tarjeta" de la barra de abajo): regresa a donde estaba.
  await page.goto(`${PUBLIC}/tienda?categoria=${encodeURIComponent(CATEGORY)}`);
  await page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Mi tarjeta" }).click();
  await page.waitForURL(/\/lealtad\//);
  await page.getByRole("button", { name: "Volver" }).click();
  await page.waitForURL(/\/tienda\?categoria=/);
  await expect(page.getByRole("link", { name: new RegExp(NAME) }).first()).toBeVisible();
});
