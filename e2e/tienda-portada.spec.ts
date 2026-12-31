import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { db, loginAdmin } from "./helpers";
import { PUBLIC_PORT } from "../playwright.config";
import { DEFAULT_BRANCH_ID as BRANCH, DEFAULT_STOCK_LOCATION_ID as LOCATION } from "../lib/constants";

// Portada de la tienda (rediseño, fase 13): producto estrella, los tres datos,
// ¿Qué necesita hoy?, Para consentirlo hoy, Solo hay una y la búsqueda.
const PUBLIC = `http://127.0.0.1:${PUBLIC_PORT}`;
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const N = {
  star: `Cama Portada ${STAMP}`,
  second: `Pelota Portada ${STAMP}`,
  options: `Collar Portada ${STAMP}`,
  unique: `Suéter Portada ${STAMP}`,
};
const TAGLINE = "Que duerma como rey.";
const SLUG = `portada-${STAMP}`;
const ids: Record<keyof typeof N, string> = { star: "", second: "", options: "", unique: "" };
let hidden: string[] = [];
let original: Record<string, unknown> = {};

test.describe.configure({ mode: "serial" });
test.use({ viewport: { width: 360, height: 740 } });

test.beforeAll(async () => {
  const branch = await db.branch.findUniqueOrThrow({ where: { id: BRANCH } });
  original = { onlineStoreEnabled: branch.onlineStoreEnabled, storeReturnDays: branch.storeReturnDays };
  await db.branch.update({ where: { id: BRANCH }, data: { onlineStoreEnabled: true, storeReturnDays: 7 } });
  // Solo lo de esta prueba en la tienda.
  hidden = (await db.product.findMany({ where: { showOnline: true }, select: { id: true } })).map((p) => p.id);
  await db.product.updateMany({ where: { id: { in: hidden } }, data: { showOnline: false } });

  const stockCategory = await db.ingredientCategory.upsert({ where: { name: "Pet Shop" }, update: {}, create: { name: "Pet Shop" } });
  const category = async (name: string) =>
    (await db.productCategory.create({ data: { name: `${name} ${STAMP}`, icon: "Package", businessUnit: "PET_SHOP" } })).id;
  const things = await category("Cosas");
  const used = await category("Ropa de segunda mano");
  const create = async (key: keyof typeof N, categoryId: string, stocks: number[], extra: object = {}) => {
    const product = await db.product.create({
      data: {
        name: N[key],
        categoryId,
        type: "REVENTA_DIRECTA",
        isPerishable: false,
        showOnline: true,
        ...extra,
        branchProducts: { create: { branchId: BRANCH } },
      },
    });
    ids[key] = product.id;
    for (const [i, quantity] of stocks.entries()) {
      const item = await db.ingredient.create({
        data: { name: `${N[key]} ${i}`, categoryId: stockCategory.id, kind: "ATOMICO", baseUnit: "PIEZA", purchaseUnit: "PIEZA" },
      });
      await db.inventoryStock.create({ data: { ingredientId: item.id, stockLocationId: LOCATION, quantity } });
      await db.productVariant.create({
        data: { productId: product.id, name: stocks.length > 1 ? `Talla ${i}` : "Única", price: 100 + i, stockItemId: item.id },
      });
    }
  };
  await create("star", things, [3], { featured: true, tagline: TAGLINE });
  await create("second", things, [3], { featured: true, createdAt: new Date("2020-01-01") });
  await create("options", things, [2, 2]);
  await create("unique", used, [1]);
  await db.collection.create({
    data: { name: `Dormir ${STAMP}`, slug: `${SLUG}-a`, showAsNeed: true, products: { create: [{ productId: ids.star }] } },
  });
});

test.afterAll(async () => {
  await db.branch.update({ where: { id: BRANCH }, data: original as never });
  await db.collection.deleteMany({ where: { slug: { startsWith: SLUG } } });
  await db.product.updateMany({ where: { id: { in: Object.values(ids) } }, data: { isActive: false, showOnline: false } });
  await db.product.updateMany({ where: { id: { in: hidden } }, data: { showOnline: true } });
});

const noOverflow = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);

test("producto estrella: frase o nombre, se agrega con un toque y abre Agregado", async ({ page }) => {
  await page.goto(`${PUBLIC}/tienda`);
  const star = page.getByTestId("producto-estrella");
  const dots = star.getByRole("group", { name: "Destacados" }).filter({ visible: true });
  await expect(dots.getByRole("button")).toHaveCount(2);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(TAGLINE);
  // Los puntos lo cambian; sin frase, el título es el nombre.
  await dots.getByRole("button", { name: N.second }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(N.second);
  await dots.getByRole("button", { name: N.star }).click();
  await noOverflow(page);

  const cart = page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Carrito" });
  await expect(cart).toHaveAccessibleName("Carrito vacío");
  const buy = star.getByRole("button", { name: "Lo quiero · $100" });
  await buy.click();
  const sheet = page.getByRole("dialog", { name: "Agregado a tu carrito" });
  await expect(sheet).toContainText(N.star);
  await expect(sheet.getByRole("link", { name: "Pedir · $100" })).toHaveAttribute("href", "/tienda/carrito?pedir=1");
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await expect(buy).toBeFocused();
  await expect(cart).toHaveAccessibleName("Carrito: 1 pieza");
  await star.getByRole("link", { name: `Ver ${N.star}` }).click();
  await expect(page.getByRole("heading", { level: 1, name: N.star })).toBeVisible();
});

test("los tres datos y, desde la tarjeta, agregar sin salir; con opciones abre la ficha", async ({ page }) => {
  await page.goto(`${PUBLIC}/tienda`);
  await expect(page.getByRole("list", { name: "Compra tranquilo" }).getByRole("listitem")).toHaveCount(3);
  await expect(page.getByRole("list", { name: "Compra tranquilo" })).toContainText("7 días para cambiarlo");
  const treats = page.getByRole("region", { name: "Para consentirlo hoy" });
  await treats.getByRole("button", { name: `Agregar al carrito: ${N.second}` }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByTestId("barra-carrito")).toHaveAccessibleName("Carrito: 1 pieza");
  await expect(treats.getByRole("link", { name: `Ver opciones de ${N.options}` })).toHaveAttribute(
    "href",
    `/tienda/producto/${ids.options}`
  );
  // La pieza única va en su sección, no aquí.
  await expect(treats.getByText(N.unique)).toHaveCount(0);
});

test("Solo hay una: segunda mano con una pieza; vendida, la sección no sale", async ({ page }) => {
  await page.goto(`${PUBLIC}/tienda`);
  const unique = page.getByRole("region", { name: "Solo hay una" });
  await unique.getByRole("button", { name: `Agregar al carrito: ${N.unique}` }).click();
  await expect(unique.getByRole("link", { name: `${N.unique}: en tu carrito` })).toBeVisible();
  await unique.getByRole("link", { name: "Ver toda" }).click();
  await expect(page).toHaveURL(/condicion=segunda-mano/);
  await expect(page.getByTestId("tarjeta-producto")).toHaveCount(1);
  await page.goBack();
  await expect(unique).toBeVisible();

  const { stockItemId } = await db.productVariant.findFirstOrThrow({ where: { productId: ids.unique } });
  await db.inventoryStock.updateMany({ where: { ingredientId: stockItemId! }, data: { quantity: 0 } });
  await page.reload();
  await expect(page.getByTestId("producto-estrella")).toBeVisible();
  await expect(unique).toHaveCount(0);
});

test("¿Qué necesita hoy? sale con dos colecciones marcadas y abre la colección", async ({ page }) => {
  await page.goto(`${PUBLIC}/tienda`);
  await expect(page.getByTestId("producto-estrella")).toBeVisible();
  const needs = page.getByRole("region", { name: "¿Qué necesita hoy?" });
  await expect(needs).toHaveCount(0);

  await page.setViewportSize({ width: 1280, height: 900 });
  await loginAdmin(page);
  await page.goto("/configuracion/colecciones");
  await page.getByRole("button", { name: "Nueva colección" }).click();
  await page.getByLabel("Nombre").fill(`Jugar ${STAMP}`);
  await page.getByLabel("Identificador del link").fill(`${SLUG}-b`);
  await page.getByRole("checkbox", { name: /¿Qué necesita hoy\?/ }).check();
  await page.getByLabel("Buscar productos").fill(N.second);
  await page.getByRole("checkbox", { name: new RegExp(N.second) }).check();
  await page.getByRole("button", { name: "Guardar" }).click();
  await expect.poll(async () => (await db.collection.findUnique({ where: { slug: `${SLUG}-b` } }))?.showAsNeed).toBe(true);

  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto(`${PUBLIC}/tienda`);
  await expect(needs.getByRole("link")).toHaveCount(2);
  await noOverflow(page);
  await needs.getByRole("link", { name: `Dormir ${STAMP}` }).click();
  await expect(page.getByRole("heading", { level: 1, name: `Dormir ${STAMP}` })).toBeVisible();
  await expect(page.getByTestId("tarjeta-producto")).toHaveCount(1);
  await page.getByRole("link", { name: "Volver a la tienda" }).click();
  await expect(page.getByTestId("producto-estrella")).toBeVisible();
});

test("buscar: al escribir rápido no se pierde nada y la barra de arriba usa el mismo buscador", async ({ page }) => {
  await page.goto(`${PUBLIC}/tienda`);
  await page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Buscar" }).click();
  const box = page.getByRole("searchbox", { name: "Buscar productos" });
  await box.pressSequentially(N.second, { delay: 15 });
  await expect(page.getByTestId("tarjeta-producto")).toHaveCount(1);
  await expect(page).toHaveURL(/q=Pelota/);
  await page.waitForTimeout(500);
  await expect(box).toHaveValue(N.second);
  // Borrado, sigue en Buscar con las categorías.
  await box.fill("");
  await expect(page.getByRole("region", { name: "Categorías" })).toBeVisible();

  await page.setViewportSize({ width: 1180, height: 820 });
  await page.goto(`${PUBLIC}/tienda`);
  await box.pressSequentially(N.second, { delay: 15 });
  await expect(page.getByTestId("tarjeta-producto")).toHaveCount(1);
  await expect(box).toHaveValue(N.second);
  await expect(box).toBeFocused();
  // En otra página, con Enter.
  await page.goto(`${PUBLIC}/tienda/producto/${ids.star}`);
  await box.fill(N.second);
  await box.press("Enter");
  await expect(page).toHaveURL(/\/tienda\?q=/);
  await expect(page.getByTestId("tarjeta-producto")).toHaveCount(1);
});

test("con reducir movimiento nada se anima", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(`${PUBLIC}/tienda`);
  await page.getByTestId("producto-estrella").getByRole("button", { name: /^Lo quiero/ }).click();
  await expect(page.getByRole("dialog", { name: "Agregado a tu carrito" })).toBeVisible();
  expect(await page.evaluate(() => document.getAnimations().filter((a) => a instanceof CSSAnimation).length)).toBe(0);
});

test("accesibilidad: portada, búsqueda, lista y Agregado sin faltas graves", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const check = async (what: string) => {
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`), what).toEqual([]);
  };
  for (const width of [390, 1180]) {
    await page.setViewportSize({ width, height: 844 });
    for (const path of ["/tienda", "/tienda?buscar=1", "/tienda?q=xilofono", `/tienda?coleccion=${SLUG}-a`]) {
      await page.goto(`${PUBLIC}${path}`);
      await check(`${width} ${path}`);
    }
    await page.goto(`${PUBLIC}/tienda`);
    await page.getByRole("button", { name: /^Lo quiero/ }).filter({ visible: true }).click();
    await check(`${width} Agregado`);
  }
});

// Con internet lento se puede escribir antes de que la página esté lista: lo
// escrito no se borra. Se retrasa todo el código, o solo el del catálogo (la
// barra de arriba ya responde y él todavía no).
for (const [name, width, path, held] of [
  ["computadora, nada listo", 1180, "/tienda", /\/_next\/static\/.*\.js/],
  ["computadora, solo la barra lista", 1180, "/tienda", /\/chunks\/app\/tienda\/page-.*\.js/],
  ["celular", 390, "/tienda?buscar=1", /\/_next\/static\/.*\.js/],
] as const) {
  test(`buscar antes de que cargue la página: ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 820 });
    let release = () => {};
    const ready = new Promise<void>((resolve) => (release = resolve));
    let waiting = 0;
    await page.route(held, async (route) => {
      waiting++;
      await ready;
      await route.continue();
    });
    await page.goto(`${PUBLIC}${path}`, { waitUntil: "commit" });
    const box = page.getByRole("searchbox", { name: "Buscar productos" });
    await expect(box).toBeVisible();
    // Da tiempo a que lo que no se retrasa quede listo.
    if (name.includes("barra")) await page.waitForLoadState("networkidle", { timeout: 3000 }).catch(() => {});
    await box.fill(N.second);
    expect(waiting).toBeGreaterThan(0);
    release();
    await expect(page.getByTestId("tarjeta-producto")).toHaveCount(1);
    await expect(box).toHaveValue(N.second);
    await expect(page).toHaveURL(/[?&]q=/);
  });
}
