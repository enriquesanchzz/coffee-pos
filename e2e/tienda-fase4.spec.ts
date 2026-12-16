import { expect, test, type Page } from "@playwright/test";
import { randomBytes, scryptSync } from "node:crypto";
import { db, loginAdmin } from "./helpers";
import { PUBLIC_PORT } from "../playwright.config";

// Tienda, Fase 4 (auditoría 15/12/2026), en celular: banner compacto que
// promociona la colección destacada (textos configurables), gato solo si
// hay algo para gato, "Mi tarjeta" con texto y franja de lealtad desde la
// configuración (oculta con sesión).
const PUBLIC = `http://127.0.0.1:${PUBLIC_PORT}`;
const BRANCH = "branch-principal";
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const CATEGORY = `Juguetes F4 ${STAMP}`;
const CAT_CATEGORY = `Juguetes para gato F4 ${STAMP}`;
const NAMES = { pelota: `Pelota F4 ${STAMP}`, raton: `Ratón F4 ${STAMP}` };
const SLUG = `f4-${STAMP}`;
const CUSTOMER = { name: `Cliente F4 ${STAMP}`, phone: `37${STAMP}` };
const PASSWORD = "perrito-feliz-4";
const ids: Record<keyof typeof NAMES, string> = { pelota: "", raton: "" };

// Mismo formato que lib/password.ts hashSecret (sal:scrypt).
function hashSecret(plain: string) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(plain, salt, 64).toString("hex")}`;
}

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
test.describe.configure({ mode: "serial" });

let original: Record<string, unknown> = {};

test.beforeAll(async () => {
  const branch = await db.branch.findUniqueOrThrow({ where: { id: BRANCH } });
  original = {
    onlineStoreEnabled: branch.onlineStoreEnabled,
    webSignupEnabled: branch.webSignupEnabled,
    storeLoyaltyText: branch.storeLoyaltyText,
  };
  await db.branch.update({
    where: { id: BRANCH },
    data: { onlineStoreEnabled: true, webSignupEnabled: true, storeLoyaltyText: "Gana puntos F4 en cada compra" },
  });
  const category = await db.productCategory.create({ data: { name: CATEGORY, businessUnit: "PET_SHOP" } });
  const catCategory = await db.productCategory.create({ data: { name: CAT_CATEGORY, businessUnit: "PET_SHOP" } });
  const stockCategory = await db.ingredientCategory.upsert({ where: { name: "Pet Shop" }, update: {}, create: { name: "Pet Shop" } });
  for (const [key, categoryId] of [
    ["pelota", category.id],
    ["raton", catCategory.id],
  ] as const) {
    const product = await db.product.create({
      data: {
        name: NAMES[key],
        categoryId,
        type: "REVENTA_DIRECTA",
        isPerishable: false,
        // El ratón (para gato) empieza oculto: el gato solo sale cuando se muestra.
        showOnline: key === "pelota",
        variants: { create: [{ name: "Única", price: 80 }] },
        branchProducts: { create: { branchId: BRANCH } },
      },
      include: { variants: true },
    });
    ids[key] = product.id;
    const item = await db.ingredient.create({
      data: { name: `${NAMES[key]} — Única`, categoryId: stockCategory.id, kind: "ATOMICO", baseUnit: "PIEZA", purchaseUnit: "PIEZA" },
    });
    await db.productVariant.update({ where: { id: product.variants[0].id }, data: { stockItemId: item.id } });
    await db.inventoryStock.create({ data: { ingredientId: item.id, stockLocationId: "stock-branch-principal", quantity: 5 } });
  }
  // Destacada y primera en orden, con banner configurado.
  await db.collection.create({
    data: {
      name: `Fiestas F4 ${STAMP}`,
      slug: SLUG,
      featured: true,
      sortOrder: 0,
      bannerTitle: `Todo para las fiestas ${STAMP}`,
      bannerText: "Suéteres y disfraces",
      bannerCta: "Ver regalos",
      products: { create: [{ productId: ids.pelota }] },
    },
  });
  await db.customer.create({
    data: { ...CUSTOMER, passwordHash: hashSecret(PASSWORD), passwordSetAt: new Date(), loyaltyCard: { create: {} } },
  });
});

test.afterAll(async () => {
  await db.branch.update({ where: { id: BRANCH }, data: original as never });
  await db.collection.deleteMany({ where: { slug: { startsWith: SLUG } } });
  await db.product.updateMany({ where: { name: { in: Object.values(NAMES) } }, data: { isActive: false, showOnline: false } });
});

const noOverflow = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

test("banner compacto con la colección destacada; la primera fila asoma sin scroll", async ({ page }) => {
  await page.goto(`${PUBLIC}/tienda`);
  const hero = page.getByRole("region", { name: `Todo para las fiestas ${STAMP}` });
  await expect(hero).toBeVisible();
  await expect(hero.getByText("Suéteres y disfraces")).toBeVisible();
  // Antes 257 px; ahora ~125 px con título de una línea y ≤ 180 con título largo y texto.
  expect((await hero.boundingBox())!.height).toBeLessThanOrEqual(180);
  // Sin categoría para gato visible, sin gato.
  await expect(page.locator("svg.lucide-cat")).toHaveCount(0);
  // La primera fila de tarjetas empieza dentro de la primera pantalla.
  const first = page.getByTestId("tarjeta-producto").first();
  expect((await first.boundingBox())!.y).toBeLessThan(844 - 200);
  await noOverflow(page);

  await hero.getByRole("button", { name: "Ver regalos →" }).click();
  await expect(page).toHaveURL(new RegExp(`coleccion=${SLUG}`));
  await expect(page.getByTestId("tarjeta-producto")).toHaveText([new RegExp(NAMES.pelota)]);
});

test("el gato solo aparece si hay una categoría para gato (en pantallas anchas)", async ({ page }) => {
  await db.product.update({ where: { id: ids.raton }, data: { showOnline: true } });
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.goto(`${PUBLIC}/tienda`);
  await expect(page.locator("svg.lucide-cat")).toHaveCount(1);
  await db.product.update({ where: { id: ids.raton }, data: { showOnline: false } });
});

test("Mi tarjeta: texto visible en el celular y nombre accesible", async ({ page }) => {
  await page.goto(`${PUBLIC}/tienda`);
  const link = page.getByRole("navigation", { name: "Tienda" }).getByRole("link", { name: "Mi tarjeta de puntos" });
  await expect(link).toBeVisible();
  await expect(link.getByText("Mi tarjeta", { exact: true }).first()).toBeVisible();
});

test("franja de lealtad: bajo el buscador y en el carrito; oculta con sesión o sin texto", async ({ page }) => {
  await page.goto(`${PUBLIC}/tienda?q=${STAMP}`);
  const strip = page.getByTestId("franja-lealtad");
  await expect(strip).toContainText("Gana puntos F4 en cada compra");
  await expect(strip).toHaveAttribute("href", "/registro");
  await expect(page.getByRole("link", { name: /Gana puntos F4 en cada compra\s+Crea tu tarjeta →/ })).toBeVisible();
  const searchY = (await page.getByLabel("Buscar productos").boundingBox())!.y;
  expect((await strip.boundingBox())!.y).toBeGreaterThan(searchY);
  await noOverflow(page);

  await page
    .getByTestId("tarjeta-producto")
    .filter({ hasText: NAMES.pelota })
    .getByRole("button", { name: `Agregar al carrito: ${NAMES.pelota}` })
    .click();
  await page.goto(`${PUBLIC}/tienda/carrito`);
  await expect(page.getByTestId("franja-lealtad")).toContainText("Gana puntos F4 en cada compra");
  await noOverflow(page);

  // Registro en línea cerrado: la franja sin enlace.
  await db.branch.update({ where: { id: BRANCH }, data: { webSignupEnabled: false } });
  await page.goto(`${PUBLIC}/tienda`);
  await expect(page.getByTestId("franja-lealtad")).toBeVisible();
  await expect(page.getByTestId("franja-lealtad")).not.toHaveAttribute("href", /.*/);
  await expect(page.getByTestId("franja-lealtad")).not.toContainText("Crea tu tarjeta");
  await db.branch.update({ where: { id: BRANCH }, data: { webSignupEnabled: true } });

  // Con sesión: no hay franja.
  await page.goto(`${PUBLIC}/cuenta/entrar`);
  await page.getByLabel("Teléfono (WhatsApp)").fill(CUSTOMER.phone);
  await page.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL(/\/cuenta$/);
  await page.goto(`${PUBLIC}/tienda`);
  await expect(page.getByRole("searchbox")).toBeVisible();
  await expect(page.getByTestId("franja-lealtad")).toHaveCount(0);
  await page.goto(`${PUBLIC}/tienda/carrito`);
  await expect(page.getByRole("heading", { name: "Tu carrito" })).toBeVisible();
  await expect(page.getByTestId("franja-lealtad")).toHaveCount(0);
});

test("sin texto configurado no hay franja", async ({ page }) => {
  await db.branch.update({ where: { id: BRANCH }, data: { storeLoyaltyText: null } });
  await page.goto(`${PUBLIC}/tienda`);
  await expect(page.getByRole("searchbox")).toBeVisible();
  await expect(page.getByTestId("franja-lealtad")).toHaveCount(0);
});

test("Administración: texto de la franja y banner de la colección", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await loginAdmin(page);
  await page.goto("/configuracion/sitio-web");
  await page.getByLabel("Franja de lealtad (opcional)").fill("  Junta puntos   y canjéalos  ");
  await page.getByRole("button", { name: "Guardar", exact: true }).nth(1).click();
  await expect
    .poll(async () => (await db.branch.findUniqueOrThrow({ where: { id: BRANCH } })).storeLoyaltyText)
    .toBe("Junta puntos y canjéalos");

  await page.goto("/configuracion/colecciones");
  await page.getByRole("button", { name: `Editar Fiestas F4 ${STAMP}` }).click();
  await expect(page.getByLabel("Título")).toHaveValue(`Todo para las fiestas ${STAMP}`);
  await page.getByLabel("Texto del botón").fill("");
  await page.getByLabel("Texto", { exact: true }).fill("Nuevo texto F4");
  await page.getByRole("button", { name: "Guardar" }).click();
  await expect
    .poll(async () => (await db.collection.findUniqueOrThrow({ where: { slug: SLUG } })).bannerText)
    .toBe("Nuevo texto F4");
  expect((await db.collection.findUniqueOrThrow({ where: { slug: SLUG } })).bannerCta).toBeNull();
});
