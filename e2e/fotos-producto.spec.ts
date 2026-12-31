import { expect, test } from "@playwright/test";
import { db, loginAdmin, png, startNewProduct, openFold } from "./helpers";
import { PUBLIC_PORT } from "../playwright.config";

// Galería de fotos y descripción de un producto de Pet Shop: se editan en
// la ficha del producto y se ven en la tienda en línea.
const PUBLIC = `http://127.0.0.1:${PUBLIC_PORT}`;
const STAMP = String(Date.now() % 100000000);
const PRODUCT = `Juguete Fotos ${STAMP}`;


test("varias fotos y descripción en la ficha, y la galería en la tienda", async ({ page }) => {
  const category = await db.productCategory.create({ data: { name: `Juguetes Fotos ${STAMP}`, businessUnit: "PET_SHOP" } });
  const product = await db.product.create({
    data: {
      name: PRODUCT,
      categoryId: category.id,
      type: "REVENTA_DIRECTA",
      isPerishable: false,
      variants: { create: { name: "Única", price: 99 } },
      branchProducts: { create: { branchId: "branch-principal" } },
    },
    include: { variants: true },
  });

  await loginAdmin(page);
  await page.goto("/productos");
  await page.getByRole("button", { name: "Pet Shop", exact: true }).click();
  await page.getByLabel("Buscar producto").fill(PRODUCT);
  await page.getByText(PRODUCT).first().click();

  await page.locator(`#product-photos-${product.id}`).setInputFiles([
    { name: "roja.png", mimeType: "image/png", buffer: png(220, 40, 40) },
    { name: "azul.png", mimeType: "image/png", buffer: png(40, 40, 220) },
  ]);
  await expect(page.getByRole("img", { name: "Foto principal" })).toBeVisible();
  await expect(page.getByRole("img", { name: "Foto 2" })).toBeVisible();
  await page.getByLabel("Descripción (opcional)").fill("Mordedera de hule natural.");
  await page.getByRole("button", { name: "Guardar tienda en línea" }).click();
  await expect
    .poll(async () => (await db.product.findUniqueOrThrow({ where: { id: product.id } })).imageUrls.length)
    .toBe(1);
  const saved = await db.product.findUniqueOrThrow({ where: { id: product.id } });
  expect(saved.imageUrl).toMatch(/^\/media\/.+\.webp$/);
  expect(saved.onlineDescription).toBe("Mordedera de hule natural.");

  // La segunda pasa a ser la principal (después de que la ficha se recarga).
  await expect(page.getByRole("button", { name: "Guardar tienda en línea" })).toBeDisabled();
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Hacer principal la foto 2" }).click();
  await page.getByRole("button", { name: "Guardar tienda en línea" }).click();
  await expect
    .poll(async () => (await db.product.findUniqueOrThrow({ where: { id: product.id } })).imageUrl)
    .toBe(saved.imageUrls[0]);

  // En la tienda: galería con las dos fotos.
  const stockCategory = await db.ingredientCategory.upsert({ where: { name: "Pet Shop" }, update: {}, create: { name: "Pet Shop" } });
  const item = await db.ingredient.create({
    data: { name: `${PRODUCT} — Única`, categoryId: stockCategory.id, kind: "ATOMICO", baseUnit: "PIEZA", purchaseUnit: "PIEZA" },
  });
  await db.productVariant.update({ where: { id: product.variants[0].id }, data: { stockItemId: item.id } });
  await db.inventoryStock.create({ data: { ingredientId: item.id, stockLocationId: "stock-branch-principal", quantity: 5 } });
  await db.branch.updateMany({ data: { onlineStoreEnabled: true } });
  try {
    await page.goto(`${PUBLIC}/tienda/producto/${product.id}`);
    await openFold(page, "Más detalles");
    await expect(page.getByText("Mordedera de hule natural.")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Ver foto/ })).toHaveCount(2);
    await page.getByRole("button", { name: "Ver foto 2" }).click();
    await expect(page.getByRole("img", { name: `${PRODUCT}, foto 2 de 2` })).toBeInViewport();
    await expect(page.getByRole("button", { name: "Ver foto 2" })).toHaveAttribute("aria-current", "true");
    // Deslizar (scroll horizontal) también cambia de foto.
    await page.getByRole("group", { name: `Fotos de ${PRODUCT}` }).evaluate((el) => el.scrollTo({ left: 0 }));
    await expect(page.getByRole("button", { name: "Ver foto 1" })).toHaveAttribute("aria-current", "true");
  } finally {
    await db.branch.updateMany({ data: { onlineStoreEnabled: false } });
  }
});

async function altaCategory() {
  const name = `Pet Alta ${STAMP}`;
  return (
    (await db.productCategory.findUnique({ where: { name } })) ??
    (await db.productCategory.create({ data: { name, businessUnit: "PET_SHOP" } }))
  );
}

test("el alta de un producto de reventa pide fotos (varias) y descripción", async ({ page }) => {
  const category = await altaCategory();
  await loginAdmin(page);
  await startNewProduct(page, "Pet Shop", category.name);
  await expect(page.locator("#product-photos")).toHaveAttribute("multiple", "");
  await expect(page.getByLabel("Descripción (opcional)")).toBeVisible();
});

test("alta de Pet Shop con una sola presentación: solo precio, existencias y fotos", async ({ page }) => {
  const name = `Pelota Alta ${STAMP}`;
  const category = await altaCategory();
  await loginAdmin(page);
  await startNewProduct(page, "Pet Shop", category.name);
  await page.getByLabel("Nombre", { exact: true }).fill(name);
  await page.locator("#product-photos").setInputFiles([
    { name: "a.png", mimeType: "image/png", buffer: png(10, 200, 10) },
    { name: "b.png", mimeType: "image/png", buffer: png(200, 200, 10) },
  ]);
  await expect(page.getByRole("img", { name: "Foto 2" })).toBeVisible();
  await page.getByLabel("Descripción (opcional)").fill("Pelota que rebota.");
  // Sin variantes (por defecto): no hay "Variante 1" ni nombre de variante.
  await expect(page.getByText("Variante 1")).toHaveCount(0);
  // La segunda foto pasa a ser la principal (◀ ▶ o arrastrando).
  const second = await page.getByRole("img", { name: "Foto 2" }).getAttribute("src");
  await page.getByRole("button", { name: "Mover la foto 2 a la izquierda" }).click();
  await expect(page.getByRole("img", { name: "Foto principal" })).toHaveAttribute("src", second!);
  await page.getByLabel("Costo", { exact: true }).fill("40");
  await page.getByLabel("Precio", { exact: true }).fill("85");
  await page.getByLabel("Piezas").fill("5");
  await page.getByRole("button", { name: "Crear producto" }).click();

  await expect.poll(async () => (await db.product.findFirst({ where: { name } }))?.id ?? null).not.toBeNull();
  const product = await db.product.findFirstOrThrow({ where: { name }, include: { variants: { include: { stockItem: true } } } });
  expect(product.onlineDescription).toBe("Pelota que rebota.");
  expect(product.imageUrls).toHaveLength(1);
  expect(product.imageUrl).toBe(second);
  expect(product.variants).toHaveLength(1);
  expect(product.variants[0].name).toBe("Única");
  expect(product.variants[0].price.toNumber()).toBe(85);
  const stock = await db.inventoryStock.findFirstOrThrow({ where: { ingredientId: product.variants[0].stockItemId! } });
  expect(stock.quantity.toNumber()).toBe(5);
});
