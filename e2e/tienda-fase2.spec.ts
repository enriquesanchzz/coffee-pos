import { expect, test, type Page } from "@playwright/test";
import { db, loginAdmin } from "./helpers";
import { PUBLIC_PORT } from "../playwright.config";

// Tienda, Fase 2 (auditoría 15/12/2026): nombre corto de categoría solo en
// la tarjeta, subcategorías en una segunda fila, colecciones (manual y
// "Regalos por menos de $X"), filtros Talla y Tamaño de perro, y "Ocultar
// agotados" prendido por defecto. En celular (390 × 844).
const PUBLIC = `http://127.0.0.1:${PUBLIC_PORT}`;
const BRANCH = "branch-principal";
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const ROPA = `Ropa F2 ${STAMP}`;
const JUGUETES = `Juguetes F2 ${STAMP}`;
const SUB = { vestidos: `Vestidos F2 ${STAMP}`, sueteres: `Suéteres F2 ${STAMP}`, pelotas: `Pelotas F2 ${STAMP}` };
const NAMES = {
  vestido: `Vestido F2 ${STAMP}`,
  sueter: `Suéter F2 ${STAMP}`,
  agotado: `Sudadera agotada F2 ${STAMP}`,
  pelota: `Pelota F2 ${STAMP}`,
  cuerda: `Cuerda F2 ${STAMP}`,
};
const SLUG = `f2-${STAMP}`;
const COLLECTION = `Colección F2 ${STAMP}`;

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
test.describe.configure({ mode: "serial" });

let original: { onlineStoreEnabled: boolean; storeGiftMaxPrice: unknown } = { onlineStoreEnabled: false, storeGiftMaxPrice: null };

test.beforeAll(async () => {
  const branch = await db.branch.findUniqueOrThrow({ where: { id: BRANCH } });
  original = { onlineStoreEnabled: branch.onlineStoreEnabled, storeGiftMaxPrice: branch.storeGiftMaxPrice };
  await db.branch.update({ where: { id: BRANCH }, data: { onlineStoreEnabled: true, storeGiftMaxPrice: 70 } });

  const ropa = await db.productCategory.create({ data: { name: ROPA, businessUnit: "PET_SHOP" } });
  const juguetes = await db.productCategory.create({ data: { name: JUGUETES, shortName: "Juguetes F2", businessUnit: "PET_SHOP" } });
  const sub = {
    vestidos: await db.productCategory.create({ data: { name: SUB.vestidos, parentId: ropa.id, businessUnit: "PET_SHOP" } }),
    sueteres: await db.productCategory.create({ data: { name: SUB.sueteres, parentId: ropa.id, businessUnit: "PET_SHOP" } }),
    pelotas: await db.productCategory.create({ data: { name: SUB.pelotas, parentId: juguetes.id, businessUnit: "PET_SHOP" } }),
  };
  const stockCategory = await db.ingredientCategory.upsert({ where: { name: "Pet Shop" }, update: {}, create: { name: "Pet Shop" } });
  const rows = [
    ["vestido", sub.vestidos.id, 200, 1, "3", []],
    ["sueter", sub.sueteres.id, 150, 1, "XL", []],
    ["agotado", sub.sueteres.id, 90, 0, "2", []],
    ["pelota", sub.pelotas.id, 60, 4, null, ["MINI", "CHICO"]],
    ["cuerda", juguetes.id, 300, 2, null, ["GRANDE"]],
  ] as const;
  const ids: Record<string, string> = {};
  for (const [key, categoryId, price, qty, size, dogSizes] of rows) {
    const name = NAMES[key];
    const product = await db.product.create({
      data: {
        name,
        categoryId,
        type: "REVENTA_DIRECTA",
        isPerishable: false,
        dogSizes: [...dogSizes],
        variants: { create: [{ name: "Única", price, size }] },
        branchProducts: { create: { branchId: BRANCH } },
      },
      include: { variants: true },
    });
    ids[key] = product.id;
    const item = await db.ingredient.create({
      data: { name: `${name} — Única`, categoryId: stockCategory.id, kind: "ATOMICO", baseUnit: "PIEZA", purchaseUnit: "PIEZA" },
    });
    await db.productVariant.update({ where: { id: product.variants[0].id }, data: { stockItemId: item.id } });
    await db.inventoryStock.create({ data: { ingredientId: item.id, stockLocationId: "stock-branch-principal", quantity: qty } });
  }
  // Colección manual con el vestido y la cuerda; una vencida que no se ve.
  await db.collection.create({
    data: {
      name: COLLECTION,
      slug: SLUG,
      featured: false,
      products: { create: [{ productId: ids.vestido }, { productId: ids.cuerda }] },
    },
  });
  await db.collection.create({
    data: {
      name: `Vencida F2 ${STAMP}`,
      slug: `${SLUG}-vencida`,
      endsAt: new Date(Date.now() - 86400000),
      products: { create: [{ productId: ids.pelota }] },
    },
  });
});

test.afterAll(async () => {
  await db.branch.update({ where: { id: BRANCH }, data: original as never });
  await db.collection.deleteMany({ where: { slug: { startsWith: SLUG } } });
  await db.product.updateMany({ where: { name: { in: Object.values(NAMES) } }, data: { isActive: false, showOnline: false } });
});

const names = (page: Page) => page.getByTestId("tarjeta-producto").locator("p.line-clamp-2").allTextContents();
const chipRow = (page: Page) => page.getByRole("group", { name: "Colecciones y categorías" });
const noOverflow = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

test("categoría con nombre completo en chips y en Buscar; el corto solo en la tarjeta", async ({ page }) => {
  await page.goto(`${PUBLIC}/tienda`);
  await expect(chipRow(page).getByRole("button", { name: JUGUETES })).toBeVisible();
  const card = page.getByTestId("tarjeta-producto").filter({ hasText: NAMES.cuerda });
  await expect(card).toContainText("Juguetes F2");
  await expect(card).not.toContainText(JUGUETES);
  // Con talla, la tarjeta dice la talla.
  await expect(page.getByTestId("tarjeta-producto").filter({ hasText: NAMES.vestido })).toContainText("Talla 3");
  await page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Buscar" }).click();
  await expect(page.getByRole("region", { name: "Categorías" }).getByRole("link", { name: ROPA })).toBeVisible();
  await noOverflow(page);
});

test("subcategorías: segunda fila, URL y migas de la ficha", async ({ page }) => {
  await page.goto(`${PUBLIC}/tienda`);
  await chipRow(page).getByRole("button", { name: ROPA }).click();
  const subs = page.getByRole("group", { name: `Tipo de ${ROPA}` });
  await expect(subs.getByRole("button")).toHaveText(["Todos", SUB.sueteres, SUB.vestidos]);
  await subs.getByRole("button", { name: SUB.sueteres }).click();
  await expect(page).toHaveURL(/sub=/);
  // La sudadera está agotada: oculta por defecto.
  await expect.poll(() => names(page)).toEqual([NAMES.sueter]);
  await noOverflow(page);

  await page.getByRole("link", { name: NAMES.sueter }).click();
  const crumbs = page.getByRole("navigation", { name: /Estás en|Migas/i });
  await expect(crumbs.getByRole("link", { name: SUB.sueteres })).toHaveAttribute("href", /sub=/);
  await page.goBack();
  await expect.poll(() => names(page)).toEqual([NAMES.sueter]);
});

test("filtros Talla y Tamaño de perro solo cuando aplican; agotados ocultos y se pueden ver", async ({ page }) => {
  await page.goto(`${PUBLIC}/tienda?categoria=${encodeURIComponent(ROPA)}`);
  await page.getByRole("button", { name: "Filtrar y ordenar" }).click();
  const panel = page.getByRole("region", { name: "Filtrar y ordenar" });
  await expect(panel.getByLabel("Ocultar agotados")).toBeChecked();
  const talla = panel.getByRole("group", { name: "Talla" });
  // Ordenadas: números y luego letras (la 2 es de la agotada).
  await expect(talla.getByRole("button")).toHaveText(["Todas", "2", "3", "XL"]);
  await expect(panel.getByRole("group", { name: "Tamaño de perro" })).toHaveCount(0);
  await talla.getByRole("button", { name: "XL" }).click();
  await expect(page).toHaveURL(/talla=XL/);
  await expect.poll(() => names(page)).toEqual([NAMES.sueter]);
  await expect(page.getByRole("button", { name: "Filtrar y ordenar (1)" })).toBeVisible();
  // Talla 2: solo la agotada → aviso y botón para verla.
  await talla.getByRole("button", { name: "2", exact: true }).click();
  await expect(page.getByText("Lo que buscas está agotado por ahora.")).toBeVisible();
  await page.getByRole("button", { name: "Ver también los agotados" }).click();
  await expect.poll(() => names(page)).toEqual([NAMES.agotado]);
  await expect(page).toHaveURL(/disponibles=0/);

  await page.goto(`${PUBLIC}/tienda?categoria=${encodeURIComponent(JUGUETES)}`);
  await page.getByRole("button", { name: "Filtrar y ordenar" }).click();
  await expect(panel.getByRole("group", { name: "Talla" })).toHaveCount(0);
  const perro = panel.getByRole("group", { name: "Tamaño de perro" });
  await expect(perro.getByRole("button")).toHaveText(["Mini", "Chico", "Grande"]);
  await perro.getByRole("button", { name: "Grande" }).click();
  await expect(page).toHaveURL(/perro=grande/);
  await expect.poll(() => names(page)).toEqual([NAMES.cuerda]);
});

test("colecciones: chip vigente, la vencida no sale y la de regalos va por precio", async ({ page }) => {
  await page.goto(`${PUBLIC}/tienda`);
  await expect(chipRow(page).getByRole("button", { name: COLLECTION })).toBeVisible();
  await expect(chipRow(page).getByRole("button", { name: `Vencida F2 ${STAMP}` })).toHaveCount(0);
  await chipRow(page).getByRole("button", { name: COLLECTION }).click();
  await expect(page).toHaveURL(new RegExp(`coleccion=${SLUG}`));
  await expect.poll(async () => (await names(page)).filter((n) => n.includes(STAMP)).sort()).toEqual([NAMES.cuerda, NAMES.vestido].sort());

  await chipRow(page).getByRole("button", { name: "Regalos por menos de $70" }).click();
  const gifts = (await names(page)).filter((n) => n.includes(STAMP));
  expect(gifts).toEqual([NAMES.pelota]);
  await noOverflow(page);
});

test("Configuración → Colecciones: crear con productos y verla en la tienda", async ({ page }) => {
  await loginAdmin(page);
  await page.goto("/configuracion/colecciones");
  await page.getByRole("button", { name: "Nueva colección" }).click();
  await page.getByLabel("Nombre").fill(`Admin F2 ${STAMP}`);
  await expect(page.getByLabel("Identificador del link")).toHaveValue(`admin-f2-${STAMP}`);
  await page.getByLabel("Identificador del link").fill(`${SLUG}-admin`);
  await page.getByRole("checkbox", { name: /^Destacada/ }).check();
  await page.getByLabel("Buscar productos").fill(NAMES.pelota);
  await page.getByRole("checkbox", { name: new RegExp(NAMES.pelota) }).check();
  await page.getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByText(`Admin F2 ${STAMP}`)).toBeVisible();
  await expect(page.getByText("En la tienda").first()).toBeVisible();

  await page.goto(`${PUBLIC}/tienda?coleccion=${SLUG}-admin`);
  await expect.poll(() => names(page)).toEqual([NAMES.pelota]);
});
