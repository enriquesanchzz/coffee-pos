import { expect, test } from "@playwright/test";
import { db, loginAdmin, orderFromProduct, chooseDelivery, continueOrder } from "./helpers";
import { PUBLIC_PORT } from "../playwright.config";

// Carritos sin terminar (lib/saved-carts.ts): se guarda al revisar el
// pedido, aparece en Clientes → Carritos, el link le devuelve su carrito y
// al pedir deja de estar pendiente.
const PUBLIC = `http://127.0.0.1:${PUBLIC_PORT}`;
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const PRODUCT = `Cama Carrito ${STAMP}`;
const PHONE = `38${STAMP}`;
const NAME = `Rocío Carrito ${STAMP}`;
const BRANCH = "branch-principal";
const LOCATION = "stock-branch-principal";

let productId = "";
let variantId = "";
let storeBefore = false;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const branch = await db.branch.findUniqueOrThrow({ where: { id: BRANCH } });
  storeBefore = branch.onlineStoreEnabled;
  await db.branch.update({ where: { id: BRANCH }, data: { onlineStoreEnabled: true, storePickupEnabled: true } });
  const category = await db.productCategory.create({ data: { name: `Descanso Carrito ${STAMP}`, businessUnit: "PET_SHOP" } });
  const product = await db.product.create({
    data: {
      name: PRODUCT,
      categoryId: category.id,
      type: "REVENTA_DIRECTA",
      isPerishable: false,
      variants: { create: { name: "Única", price: 450 } },
      branchProducts: { create: { branchId: BRANCH } },
    },
    include: { variants: true },
  });
  productId = product.id;
  variantId = product.variants[0].id;
  const stockCategory = await db.ingredientCategory.upsert({ where: { name: "Pet Shop" }, update: {}, create: { name: "Pet Shop" } });
  const item = await db.ingredient.create({
    data: { name: `${PRODUCT} — Única`, categoryId: stockCategory.id, kind: "ATOMICO", baseUnit: "PIEZA", purchaseUnit: "PIEZA" },
  });
  await db.productVariant.update({ where: { id: variantId }, data: { stockItemId: item.id } });
  await db.inventoryStock.create({ data: { ingredientId: item.id, stockLocationId: LOCATION, quantity: 10 } });
});

test.afterAll(async () => {
  await db.branch.update({ where: { id: BRANCH }, data: { onlineStoreEnabled: storeBefore } });
});

// "Hace 4 horas" (updatedAt lo pone Prisma solo).
async function age(phone: string, hours: number) {
  await db.$executeRaw`UPDATE saved_carts SET "updatedAt" = now() - (${hours}::int * interval '1 hour') WHERE phone = ${phone}`;
}

test("con nombre y teléfono se guarda el carrito", async ({ page }) => {
  await page.goto(`${PUBLIC}/tienda/producto/${productId}`);
  await orderFromProduct(page);
  const pickup = page.getByRole("button", { name: /Recoger en tienda/ });
  if (await pickup.count()) await chooseDelivery(page, /Recoger en tienda/);
  await expect(page.getByText("Guardamos tu carrito con este número")).toBeVisible();
  await page.getByLabel("Tu nombre").fill(NAME);
  await page.getByLabel("Tu WhatsApp").fill(PHONE);
  await page.getByLabel("Tu WhatsApp").blur();
  await expect.poll(() => db.savedCart.count({ where: { phone: PHONE } })).toBe(1);
  const cart = await db.savedCart.findFirstOrThrow({ where: { phone: PHONE } });
  expect(cart).toMatchObject({ name: NAME, lines: [{ variantId, quantity: 1 }], orderedAt: null });
  expect(cart.subtotal.toNumber()).toBe(450);

  // Corregir el nombre no crea otro: actualiza el mismo.
  await page.getByLabel("Tu nombre").fill(`${NAME} B`);
  await page.getByLabel("Tu WhatsApp").focus();
  await expect.poll(async () => (await db.savedCart.findFirstOrThrow({ where: { phone: PHONE } })).name).toBe(`${NAME} B`);
  await page.getByLabel("Tu nombre").fill(NAME);
  await page.getByLabel("Tu WhatsApp").focus();
  await expect.poll(async () => (await db.savedCart.findFirstOrThrow({ where: { phone: PHONE } })).name).toBe(NAME);
  expect(await db.savedCart.count({ where: { phone: PHONE } })).toBe(1);
});

test("Clientes → Carritos lo muestra a las 3 horas y el link le devuelve su carrito", async ({ page, browser }) => {
  await loginAdmin(page);
  await page.goto("/clientes/carritos");
  await expect(page.getByTestId("carrito-row").filter({ hasText: NAME })).toHaveCount(0);

  await age(PHONE, 4);
  await page.reload();
  const row = page.getByTestId("carrito-row").filter({ hasText: NAME });
  await expect(row).toContainText(`1 × ${PRODUCT}`);
  await expect(row).toContainText("$450.00");
  await expect(row).toContainText("no ha aceptado WhatsApp");
  const cart = await db.savedCart.findFirstOrThrow({ where: { phone: PHONE } });
  await expect(row).toContainText(`Hola Rocío, dejaste ${PRODUCT} en tu carrito de`);
  await expect(row).toContainText(`/tienda/carrito?recuperar=${cart.token}`);
  const link = row.getByRole("link", { name: "Recordar por WhatsApp" });
  await expect(link).toHaveAttribute("href", new RegExp(`^https://wa\\.me/52${PHONE}\\?text=`));
  await link.evaluate((a) => a.removeAttribute("target"));
  await page.route("https://wa.me/**", (route) => route.fulfill({ status: 200, body: "ok" }));
  await link.click();
  await expect.poll(async () => (await db.savedCart.findFirstOrThrow({ where: { phone: PHONE } })).remindedHow).toBe("A_MANO");

  // En otro navegador (carrito vacío) el link le devuelve sus productos.
  const other = await browser.newContext();
  const customer = await other.newPage();
  await customer.goto(`${PUBLIC}/tienda/carrito?recuperar=${cart.token}`);
  await expect(customer.getByText(PRODUCT)).toBeVisible();
  await expect(customer).toHaveURL(/\/tienda\/carrito$/);
  // Token inventado: nada.
  const bogus = await customer.request.get(`${PUBLIC}/api/tienda/carrito?recuperar=noexiste123456`);
  expect((await bogus.json()).lines).toEqual([]);

  await customer.getByRole("button", { name: "Pedir" }).click();
  await expect(customer.getByTestId("pasos-pedido")).toBeVisible();
  const pickup = customer.getByRole("button", { name: /Recoger en tienda/ });
  if (await pickup.count()) await chooseDelivery(customer, /Recoger en tienda/);
  // Termina su pedido: cuenta en resultados.
  await customer.getByLabel("Tu nombre").fill(NAME);
  await customer.getByLabel("Tu WhatsApp").fill(PHONE);
  await continueOrder(customer);
  await customer.getByLabel(/Acepto el/).check();
  await customer.getByRole("button", { name: "Hacer pedido" }).click();
  await customer.waitForURL(/\/tienda\/pedido\/[a-z0-9]+$/);
  await other.close();
  await expect
    .poll(async () => (await db.savedCart.findMany({ where: { phone: PHONE, orderedAt: null } })).length)
    .toBe(0);

  await page.goto("/clientes/carritos");
  await expect(page.getByTestId("carrito-row").filter({ hasText: NAME })).toHaveCount(0);
  const results = page.getByTestId("carritos-resultados");
  const reminded = await db.savedCart.count({ where: { remindedAt: { not: null } } });
  await expect(results.locator("dd").first()).toHaveText(String(reminded));
  await expect(results.locator("dd").nth(1)).not.toHaveText(/^0/);
});

test("quitar un carrito sin recordarlo; la ruta pública ignora datos inválidos", async ({ page, request }) => {
  const phone = `39${STAMP}`;
  const post = (data: Record<string, unknown>) =>
    request.post(`${PUBLIC}/api/tienda/carrito`, { data, headers: { "Content-Type": "application/json" } });
  expect((await post({ name: "X", phone, lines: [{ variantId, quantity: 1 }] })).ok()).toBe(true);
  expect((await post({ name: "Pepe", phone: "12", lines: [{ variantId, quantity: 1 }] })).ok()).toBe(true);
  expect((await post({ name: "Pepe", phone, lines: [{ variantId: "noexiste", quantity: 1 }] })).ok()).toBe(true);
  expect(await db.savedCart.count({ where: { phone } })).toBe(0);
  expect((await post({ name: `Pepe Carrito ${STAMP}`, phone, lines: [{ variantId, quantity: 2 }] })).ok()).toBe(true);
  expect(await db.savedCart.count({ where: { phone } })).toBe(1);
  await age(phone, 5);

  await loginAdmin(page);
  await page.goto("/clientes/carritos");
  const row = page.getByTestId("carrito-row").filter({ hasText: `Pepe Carrito ${STAMP}` });
  await expect(row).toContainText(`2 × ${PRODUCT}`);
  await row.getByRole("button", { name: "Quitar" }).click();
  await expect(page.getByText(`Carrito de Pepe Carrito ${STAMP} quitado.`)).toBeVisible();
  await expect.poll(async () => !!(await db.savedCart.findFirstOrThrow({ where: { phone } })).dismissedAt).toBe(true);
});
