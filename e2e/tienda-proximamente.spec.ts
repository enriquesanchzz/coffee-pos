import { expect, test } from "@playwright/test";
import { db, loginAdmin } from "./helpers";
import { PUBLIC_PORT } from "../playwright.config";

// Antes de la apertura (lib/store-launch.ts): "En construcción" con cuenta
// regresiva, registro y niveles; nada de catálogo ni compras.
const PUBLIC = `http://127.0.0.1:${PUBLIC_PORT}`;
const BRANCH = "branch-principal";
const RUN = String(Date.now() % 100000000).padStart(8, "0");
const PHONE = `34${RUN}`;
const NAME = `Pronto Tutor ${RUN}`;
const DAY = 24 * 3600_000;

test.describe.configure({ mode: "serial" });

let original: { onlineStoreEnabled: boolean; storeLaunchAt: Date | null; webSignupEnabled: boolean; publicShowAddress: boolean; publicFullAddress: string | null };
let productId = "";

test.beforeAll(async () => {
  const b = await db.branch.findUniqueOrThrow({ where: { id: BRANCH } });
  original = {
    onlineStoreEnabled: b.onlineStoreEnabled,
    storeLaunchAt: b.storeLaunchAt,
    webSignupEnabled: b.webSignupEnabled,
    publicShowAddress: b.publicShowAddress,
    publicFullAddress: b.publicFullAddress,
  };
  const category = await db.productCategory.create({ data: { name: `Pronto ${RUN}`, businessUnit: "PET_SHOP" } });
  const stockCategory = await db.ingredientCategory.upsert({ where: { name: "Pet Shop" }, update: {}, create: { name: "Pet Shop" } });
  const p = await db.product.create({
    data: {
      name: `Pelota Pronto ${RUN}`,
      categoryId: category.id,
      type: "REVENTA_DIRECTA",
      isPerishable: false,
      variants: { create: [{ name: "Única", price: 99 }] },
      branchProducts: { create: { branchId: BRANCH } },
    },
    include: { variants: true },
  });
  productId = p.id;
  const item = await db.ingredient.create({
    data: { name: `Pelota Pronto ${RUN} — Única`, categoryId: stockCategory.id, kind: "ATOMICO", baseUnit: "PIEZA", purchaseUnit: "PIEZA" },
  });
  await db.productVariant.update({ where: { id: p.variants[0].id }, data: { stockItemId: item.id } });
  await db.inventoryStock.create({ data: { ingredientId: item.id, stockLocationId: "stock-branch-principal", quantity: 5 } });
  await db.branch.update({
    where: { id: BRANCH },
    data: { onlineStoreEnabled: true, webSignupEnabled: true, storeLaunchAt: new Date(Date.now() + 3 * DAY + 3600_000) },
  });
});

test.afterAll(async () => {
  await db.product.update({ where: { id: productId }, data: { isActive: false } });
  await db.branch.update({ where: { id: BRANCH }, data: original });
});

test("la portada es 'En construcción' con cuenta regresiva y no se ve ni se compra nada", async ({ page, request }) => {
  await page.goto(`${PUBLIC}/`);
  await expect(page).toHaveURL(/\/tienda$/);
  const splash = page.getByTestId("tienda-proximamente");
  await expect(splash.getByText("En construcción")).toBeVisible();
  await expect(splash.getByRole("heading", { name: "Estamos preparando nuestra tienda en línea" })).toBeVisible();
  const countdown = page.getByTestId("cuenta-apertura");
  await expect(countdown).toContainText("03días");
  await expect(countdown.getByText(/^Faltan 3 días, \d+ horas? y \d+ minutos?$/)).toHaveCount(1);
  // Ni productos, ni carrito, ni buscador.
  await expect(page.getByTestId("tarjeta-producto")).toHaveCount(0);
  await expect(page.locator("#buscar-tienda")).toHaveCount(0);
  await expect(page.getByRole("link", { name: /carrito/i })).toHaveCount(0);
  // Niveles y tarjeta.
  await expect(page.getByRole("heading", { name: "Cómo funciona tu tarjeta" })).toBeVisible();

  // Las demás páginas de la tienda regresan a la portada.
  for (const path of [`/tienda/producto/${productId}`, "/tienda/carrito", "/tienda/quiz"]) {
    await page.goto(`${PUBLIC}${path}`);
    await expect(page).toHaveURL(/\/tienda$/);
  }
  // Y no se aceptan pedidos.
  const order = await request.post(`${PUBLIC}/api/tienda/pedido`, { data: { name: "X", phone: "3300000000", lines: [] } });
  expect(order.status()).toBe(400);
  expect((await order.json()).error).toBe("La tienda en línea todavía no abre. ¡Muy pronto!");
  // El sitemap solo trae la portada.
  const xml = await (await request.get(`${PUBLIC}/sitemap.xml`)).text();
  expect(xml).toContain("/tienda<");
  expect(xml).not.toContain("/tienda/producto/");
});

test("se registra desde la portada de 'En construcción'", async ({ page }) => {
  await page.goto(`${PUBLIC}/tienda`);
  await page.getByRole("link", { name: "Mientras, crea tu tarjeta de lealtad" }).click();
  await expect(page).toHaveURL(/#registro$/);
  await page.getByLabel("Tu nombre").fill(NAME);
  await page.getByLabel("Teléfono (WhatsApp)").fill(PHONE);
  await page.getByLabel("Crea una contraseña").fill("firulais-2026");
  await page.getByLabel(/acepto el/).check();
  await page.getByRole("button", { name: "Crear mi tarjeta" }).click();
  await page.waitForURL(/\/lealtad\/[a-z0-9]+\?nuevo=1$/);
  await expect(page.getByText("¡Listo, ya tienes tu tarjeta!")).toBeVisible();
  // Desde la tarjeta todavía no hay "Ir a la tienda".
  await expect(page.getByRole("link", { name: "Ir a la tienda" })).toHaveCount(0);
  expect((await db.customer.findUniqueOrThrow({ where: { phone: PHONE } })).source).toBe("WEB");
});

test("la fecha se pone en Configuración y al llegar la tienda abre sola", async ({ page }) => {
  await loginAdmin(page);
  await page.goto("/configuracion/sitio-web");
  const box = page.getByTestId("apertura-tienda");
  await expect(box.getByTestId("apertura-estado")).toContainText("Ahora el público ve “En construcción”.");
  await box.getByLabel("Fecha").fill("2030-01-04");
  await box.getByLabel("Hora").fill("09:00");
  const card = page.locator("section, div").filter({ has: page.getByLabel("Tienda abierta") }).last();
  await card.getByRole("button", { name: "Guardar" }).click();
  // 4 ene 2030 09:00 en Ciudad de México = 15:00 UTC.
  await expect
    .poll(async () => (await db.branch.findUniqueOrThrow({ where: { id: BRANCH } })).storeLaunchAt?.toISOString())
    .toBe("2030-01-04T15:00:00.000Z");
  await page.goto(`${PUBLIC}/tienda`);
  await expect(page.getByTestId("tienda-proximamente")).toContainText("Abrimos el viernes 4 de enero a las 9:00");

  // A unos segundos de abrir: la cuenta llega a cero y aparece el catálogo.
  await db.branch.update({ where: { id: BRANCH }, data: { storeLaunchAt: new Date(Date.now() + 4000) } });
  await page.goto(`${PUBLIC}/tienda`);
  await expect(page.getByTestId("tienda-proximamente")).toBeVisible();
  await expect(page.locator("#buscar-tienda")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("tienda-proximamente")).toHaveCount(0);
  await page.goto(`${PUBLIC}/tienda/producto/${productId}`);
  await expect(page).toHaveURL(new RegExp(`/tienda/producto/${productId}$`));
});

test("solo en línea: el domicilio sale del pie pero sigue en el aviso de privacidad", async ({ page }) => {
  const ADDRESS = `Calle Pronto ${RUN}, Centro`;
  await db.branch.update({ where: { id: BRANCH }, data: { publicFullAddress: ADDRESS, publicShowAddress: true } });
  await page.goto(`${PUBLIC}/tienda`);
  await expect(page.locator("footer")).toContainText(ADDRESS);

  await loginAdmin(page);
  await page.goto("/configuracion/sitio-web");
  await page.getByLabel("Mostrar el domicilio en el sitio").uncheck();
  // Primera tarjeta (Sitio para clientes); la segunda es la tienda.
  await page.getByRole("button", { name: "Guardar" }).first().click();
  await expect.poll(async () => (await db.branch.findUniqueOrThrow({ where: { id: BRANCH } })).publicShowAddress).toBe(false);

  await page.goto(`${PUBLIC}/tienda`);
  await expect(page.locator("footer")).not.toContainText(ADDRESS);
  await page.goto(`${PUBLIC}/privacidad`);
  await expect(page.getByText(`con domicilio en ${ADDRESS}`)).toBeVisible();
});
