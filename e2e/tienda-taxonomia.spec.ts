import { devices, expect, test } from "@playwright/test";
import { db } from "./helpers";
import { PUBLIC_PORT } from "../playwright.config";

// Taxonomía de la tienda (lib/store-taxonomy.ts): secciones fijas en orden,
// chips de secciones sin existencias ocultos, Talla y Condición solo donde
// aplican, orden Destacados por defecto y la fila de chips que avisa que
// hay más al deslizar en el celular.
const PUBLIC = `http://127.0.0.1:${PUBLIC_PORT}`;
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const CATS = {
  ropa: `Ropa E2E ${STAMP}`,
  usada: `Ropa de segunda mano E2E ${STAMP}`,
  limpieza: `Limpieza E2E ${STAMP}`,
};
const NAMES = {
  sueter: `Suéter tejido ${STAMP}`,
  vestido: `Vestido floreado ${STAMP}`,
  chamarra: `Chamarra usada ${STAMP}`,
  spray: `Spray quitaolores ${STAMP}`,
};

test.use({ ...devices["iPhone 13"], defaultBrowserType: undefined });
test.describe.configure({ mode: "serial" });

const created: string[] = [];

async function makeProduct(category: string, name: string, variants: { name: string; price: number; qty: number }[]) {
  const cat =
    (await db.productCategory.findUnique({ where: { name: category } })) ??
    (await db.productCategory.create({ data: { name: category, businessUnit: "PET_SHOP" } }));
  const stockCategory = await db.ingredientCategory.upsert({ where: { name: "Pet Shop" }, update: {}, create: { name: "Pet Shop" } });
  const product = await db.product.create({
    data: {
      name,
      categoryId: cat.id,
      type: "REVENTA_DIRECTA",
      isPerishable: false,
      variants: { create: variants.map((v) => ({ name: v.name, price: v.price })) },
      branchProducts: { create: { branchId: "branch-principal" } },
    },
    include: { variants: true },
  });
  for (const v of product.variants) {
    const qty = variants.find((x) => x.name === v.name)!.qty;
    const item = await db.ingredient.create({
      data: { name: `${name} — ${v.name}`, categoryId: stockCategory.id, kind: "ATOMICO", baseUnit: "PIEZA", purchaseUnit: "PIEZA" },
    });
    await db.productVariant.update({ where: { id: v.id }, data: { stockItemId: item.id } });
    await db.inventoryStock.create({ data: { ingredientId: item.id, stockLocationId: "stock-branch-principal", quantity: qty } });
  }
  created.push(product.id);
}

test.beforeAll(async () => {
  await makeProduct(CATS.ropa, NAMES.sueter, [
    { name: "S", price: 250, qty: 2 },
    { name: "M", price: 250, qty: 1 },
  ]);
  await makeProduct(CATS.ropa, NAMES.vestido, [{ name: "Talla L", price: 320, qty: 1 }]);
  await makeProduct(CATS.usada, NAMES.chamarra, [{ name: "M", price: 150, qty: 1 }]);
  await makeProduct(CATS.limpieza, NAMES.spray, [{ name: "500 ml", price: 90, qty: 1 }]);
  await db.branch.updateMany({ data: { onlineStoreEnabled: true } });
});

test.afterAll(async () => {
  await db.product.updateMany({ where: { id: { in: created } }, data: { isActive: false } });
  await db.branch.updateMany({ data: { onlineStoreEnabled: false } });
});

const names = (page: import("@playwright/test").Page) =>
  page.getByTestId("tarjeta-producto").locator("p.line-clamp-2").allTextContents();

test("chips en orden fijo, sin secciones vacías, y la fila avisa que hay más", async ({ page }) => {
  await page.goto(`${PUBLIC}/tienda`);
  const chips = page.getByRole("group", { name: "Categoría" }).getByRole("button");
  const labels = await chips.allTextContents();
  expect(labels[0]).toBe("Todo");
  expect(labels).toContain("Ropa");
  const order = ["Todo", "Ropa", "Juguetes", "Camas", "Paseo", "Bienestar", "Limpieza", "Ofertas"];
  expect(labels.every((l) => order.includes(l))).toBe(true);
  expect(labels).toEqual(order.filter((l) => labels.includes(l)));
  await expect(chips.first()).toHaveAttribute("aria-pressed", "true");

  // Un chip de una línea: misma altura que los demás.
  const heights = await chips.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
  expect(new Set(heights).size).toBe(1);

  // Si la fila no cabe, el borde derecho se desvanece con una flecha.
  const row = page.getByTestId("fila-categorias");
  const overflow = await row.locator('[role="group"]').evaluate((el) => el.scrollWidth > el.clientWidth + 4);
  await expect(row).toHaveAttribute("data-more-right", String(overflow));
});

test("Ropa: talla y condición filtran; en Limpieza no hay talla", async ({ page }) => {
  await page.goto(`${PUBLIC}/tienda?categoria=ropa&q=${STAMP}`);
  await expect.poll(async () => (await names(page)).sort()).toEqual([NAMES.chamarra, NAMES.sueter, NAMES.vestido].sort());

  // Dato rápido de la tarjeta: condición o talla.
  await expect(page.getByTestId("tarjeta-producto").filter({ hasText: NAMES.chamarra })).toContainText("Segunda mano");
  await expect(page.getByTestId("tarjeta-producto").filter({ hasText: NAMES.sueter })).toContainText("Tallas S–M");
  await expect(page.getByTestId("tarjeta-producto").filter({ hasText: NAMES.vestido })).toContainText("Talla L");

  await page.getByRole("button", { name: "Filtrar y ordenar" }).click();
  const talla = page.getByRole("group", { name: "Talla" });
  await expect(talla.getByRole("button")).toHaveText(["Todas", "XS", "S", "M", "L", "XL"]);
  await talla.getByRole("button", { name: "M", exact: true }).click();
  await expect.poll(async () => (await names(page)).sort()).toEqual([NAMES.chamarra, NAMES.sueter].sort());
  await expect(page).toHaveURL(/talla=M/);

  const condicion = page.getByRole("group", { name: "Condición" });
  await expect(condicion.getByRole("button")).toHaveText(["Todos", "Nuevo", "Segunda mano"]);
  await condicion.getByRole("button", { name: "Segunda mano" }).click();
  await expect.poll(() => names(page)).toEqual([NAMES.chamarra]);
  await expect(page).toHaveURL(/condicion=segunda-mano/);

  // En Limpieza no hay talla: la que venía en la URL se ignora y el filtro no aparece.
  await page.goto(`${PUBLIC}/tienda?categoria=limpieza&talla=M&q=${STAMP}`);
  await expect.poll(() => names(page)).toEqual([NAMES.spray]);
  await expect(page).not.toHaveURL(/talla=/);
  await page.getByRole("button", { name: "Filtrar y ordenar" }).click();
  await expect(page.getByRole("group", { name: "Ordenar por" })).toBeVisible();
  await expect(page.getByRole("group", { name: "Talla" })).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Condición" })).toHaveCount(0);
});

test("el detalle enlaza a su sección", async ({ page }) => {
  await page.goto(`${PUBLIC}/tienda?categoria=ropa&q=${STAMP}`);
  await page.getByRole("link", { name: NAMES.vestido }).click();
  await expect(page.getByRole("heading", { level: 1, name: NAMES.vestido })).toBeVisible();
  await page.getByRole("navigation", { name: "Migas de pan" }).getByRole("link", { name: "Ropa" }).click();
  await page.waitForURL(/\/tienda\?categoria=ropa/);
});
