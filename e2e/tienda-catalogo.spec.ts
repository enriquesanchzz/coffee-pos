import { expect, test } from "@playwright/test";
import { db } from "./helpers";
import { PUBLIC_PORT } from "../playwright.config";

// Catálogo de la tienda: favoritos (en el navegador), ordenar y filtrar, con
// el estado en la URL para volver desde el detalle.
const PUBLIC = `http://127.0.0.1:${PUBLIC_PORT}`;
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const CATEGORY = `Catálogo E2E ${STAMP}`;
const NAMES = { a: `Árbol E2E ${STAMP}`, b: `Bola E2E ${STAMP}`, c: `Cuerda E2E ${STAMP}` };

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const category = await db.productCategory.create({ data: { name: CATEGORY, businessUnit: "PET_SHOP" } });
  const stockCategory = await db.ingredientCategory.upsert({ where: { name: "Pet Shop" }, update: {}, create: { name: "Pet Shop" } });
  // Bola $80, Árbol $300, Cuerda $150 agotada.
  for (const [name, price, qty] of [
    [NAMES.b, 80, 4],
    [NAMES.a, 300, 2],
    [NAMES.c, 150, 0],
  ] as const) {
    const product = await db.product.create({
      data: {
        name,
        categoryId: category.id,
        type: "REVENTA_DIRECTA",
        isPerishable: false,
        variants: { create: [{ name: "Única", price }] },
        branchProducts: { create: { branchId: "branch-principal" } },
      },
      include: { variants: true },
    });
    const item = await db.ingredient.create({
      data: { name: `${name} — Única`, categoryId: stockCategory.id, kind: "ATOMICO", baseUnit: "PIEZA", purchaseUnit: "PIEZA" },
    });
    await db.productVariant.update({ where: { id: product.variants[0].id }, data: { stockItemId: item.id } });
    await db.inventoryStock.create({ data: { ingredientId: item.id, stockLocationId: "stock-branch-principal", quantity: qty } });
  }
  await db.branch.updateMany({ data: { onlineStoreEnabled: true } });
});

test.afterAll(async () => {
  await db.product.updateMany({ where: { name: { in: Object.values(NAMES) } }, data: { isActive: false } });
  await db.branch.updateMany({ data: { onlineStoreEnabled: false } });
});

const names = (page: import("@playwright/test").Page) =>
  page.getByTestId("tarjeta-producto").locator("p.line-clamp-2").allTextContents();
// Solo los productos de esta prueba (su categoría), con los agotados
// visibles (vienen ocultos por defecto).
const ONLY_THESE = `${PUBLIC}/tienda?categoria=${encodeURIComponent(CATEGORY)}&disponibles=0`;

test("ordenar y filtrar el catálogo, y el estado queda en la URL", async ({ page }) => {
  // Por defecto los agotados no se ven (la Cuerda).
  await page.goto(`${PUBLIC}/tienda?categoria=${encodeURIComponent(CATEGORY)}`);
  await expect.poll(() => names(page)).toEqual([NAMES.a, NAMES.b]);
  await page.getByRole("button", { name: "Filtrar y ordenar" }).click();
  await expect(page.getByLabel("Ocultar agotados")).toBeChecked();
  await page.getByLabel("Ocultar agotados").uncheck();
  await expect(page).toHaveURL(/disponibles=0/);
  const sort = page.getByRole("group", { name: "Ordenar por" });
  await expect(sort.getByRole("button")).toHaveText(["Destacados", "Menor precio", "Mayor precio"]);
  await expect(sort.getByRole("button", { name: "Destacados" })).toHaveAttribute("aria-pressed", "true");
  await sort.getByRole("button", { name: "Menor precio" }).click();
  // Los agotados van al final al ordenar por precio.
  await expect.poll(() => names(page)).toEqual([NAMES.b, NAMES.a, NAMES.c]);
  await sort.getByRole("button", { name: "Mayor precio" }).click();
  await expect.poll(() => names(page)).toEqual([NAMES.a, NAMES.b, NAMES.c]);

  await page.getByLabel("Ocultar agotados").check();
  await page.getByLabel("Desde").fill("100");
  await expect.poll(() => names(page)).toEqual([NAMES.a]);
  // Ocultar agotados es lo normal: solo cuenta el precio.
  await expect(page.getByRole("button", { name: "Filtrar y ordenar (1)" })).toBeVisible();
  await page.getByRole("button", { name: "Ver 1 producto" }).click();
  await expect(page).toHaveURL(/orden=precio-desc/);
  await expect(page).not.toHaveURL(/disponibles/);

  // Al volver del detalle, el catálogo queda igual.
  await page.getByRole("link", { name: NAMES.a }).click();
  await expect(page.getByRole("heading", { name: NAMES.a })).toBeVisible();
  await page.goBack();
  await expect.poll(() => names(page)).toEqual([NAMES.a]);

  await page.getByRole("button", { name: "Filtrar y ordenar (1)" }).click();
  await page.getByRole("button", { name: "Quitar filtros" }).click();
  // Destacados (lo más nuevo primero) y la Cuerda agotada, oculta.
  await expect.poll(() => names(page)).toEqual([NAMES.a, NAMES.b]);
});

test("favoritos: se guardan en el navegador y se filtran", async ({ page }) => {
  await page.goto(ONLY_THESE);
  await page.getByRole("button", { name: "Favoritos", exact: true }).click();
  await expect(page.getByText("Aún no tienes favoritos.")).toBeVisible();
  await page.getByRole("button", { name: "Favoritos", exact: true }).click();

  const heart = page.getByRole("button", { name: `Guardar ${NAMES.b} en favoritos` });
  await heart.click();
  await expect(heart).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("status").filter({ hasText: "guardado en favoritos" })).toBeAttached();

  // También desde el detalle, y sobrevive a recargar.
  await page.getByRole("link", { name: NAMES.c }).click();
  await page.getByRole("button", { name: `Guardar ${NAMES.c} en favoritos` }).click();
  await page.goto(`${ONLY_THESE}&favoritos=1`);
  await expect(page.getByRole("button", { name: "Favoritos (2)" })).toHaveAttribute("aria-pressed", "true");
  await expect.poll(async () => (await names(page)).sort()).toEqual([NAMES.b, NAMES.c].sort());

  await page.getByRole("button", { name: `Guardar ${NAMES.b} en favoritos` }).click();
  await expect.poll(() => names(page)).toEqual([NAMES.c]);
});

test("la tarjeta agrega al carrito y el + respeta las existencias", async ({ page }) => {
  await page.goto(ONLY_THESE);
  const arbol = page.getByTestId("tarjeta-producto").filter({ hasText: NAMES.a });
  await arbol.getByRole("button", { name: `Agregar al carrito: ${NAMES.a}` }).click();
  const control = arbol.getByRole("group", { name: `${NAMES.a} en tu carrito` });
  await expect(control).toContainText("1");
  // Hay 2 piezas: el + agrega la segunda y luego se apaga.
  await control.getByRole("button", { name: `Agregar otro ${NAMES.a}` }).click();
  await expect(control).toContainText("2");
  await expect(control.getByRole("button", { name: `${NAMES.a}: ya tienes todas las piezas` })).toBeDisabled();
  await control.getByRole("button", { name: `Quitar uno de ${NAMES.a}` }).click();
  await control.getByRole("button", { name: `Quitar ${NAMES.a} del carrito` }).click();
  await expect(arbol.getByRole("button", { name: `Agregar al carrito: ${NAMES.a}` })).toBeVisible();

  const cuerda = page.getByTestId("tarjeta-producto").filter({ hasText: NAMES.c });
  await expect(cuerda.getByText("Agotado")).toBeVisible();
  await expect(cuerda.getByRole("button")).toHaveCount(1); // solo el corazón
});
