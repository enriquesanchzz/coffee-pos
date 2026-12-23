import { expect, test } from "@playwright/test";
import { db, loginAdmin } from "./helpers";
import { PUBLIC_PORT } from "../playwright.config";

// "Avísame cuando llegue" (lib/stock-alerts.ts): el cliente deja su
// WhatsApp en una opción agotada, llega la mercancía y se le avisa desde
// Clientes → Avísame.
const PUBLIC = `http://127.0.0.1:${PUBLIC_PORT}`;
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const PRODUCT = `Arnés Avísame ${STAMP}`;
const PHONE = `35${STAMP}`;
const BRANCH = "branch-principal";
const LOCATION = "stock-branch-principal";

let productId = "";
let grandeId = "";
let grandeStockId = "";
let chicoId = "";
let storeBefore = false;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  storeBefore = (await db.branch.findUniqueOrThrow({ where: { id: BRANCH } })).onlineStoreEnabled;
  await db.branch.update({ where: { id: BRANCH }, data: { onlineStoreEnabled: true } });
  const category = await db.productCategory.create({ data: { name: `Paseo Avísame ${STAMP}`, businessUnit: "PET_SHOP" } });
  const product = await db.product.create({
    data: {
      name: PRODUCT,
      categoryId: category.id,
      type: "REVENTA_DIRECTA",
      isPerishable: false,
      variants: { create: [{ name: "Chico", price: 250 }, { name: "Grande", price: 320 }] },
      branchProducts: { create: { branchId: BRANCH } },
    },
    include: { variants: true },
  });
  productId = product.id;
  const stockCategory = await db.ingredientCategory.upsert({ where: { name: "Pet Shop" }, update: {}, create: { name: "Pet Shop" } });
  for (const variant of product.variants) {
    const item = await db.ingredient.create({
      data: { name: `${PRODUCT} — ${variant.name}`, categoryId: stockCategory.id, kind: "ATOMICO", baseUnit: "PIEZA", purchaseUnit: "PIEZA" },
    });
    await db.productVariant.update({ where: { id: variant.id }, data: { stockItemId: item.id } });
    await db.inventoryStock.create({
      data: { ingredientId: item.id, stockLocationId: LOCATION, quantity: variant.name === "Chico" ? 2 : 0 },
    });
    if (variant.name === "Grande") {
      grandeId = variant.id;
      grandeStockId = item.id;
    } else chicoId = variant.id;
  }
});

test.afterAll(async () => {
  await db.branch.update({ where: { id: BRANCH }, data: { onlineStoreEnabled: storeBefore } });
});

test("el cliente pide que le avisen de una opción agotada", async ({ page }) => {
  await page.goto(`${PUBLIC}/tienda/producto/${productId}`);
  await page.getByRole("button", { name: "Grande · agotado" }).click();
  await page.getByRole("button", { name: "Avísame cuando llegue" }).click();
  const form = page.getByTestId("avisame-form");
  await form.getByLabel("Tu nombre").fill(`Lupita Avísame ${STAMP}`);
  await form.getByLabel("Tu WhatsApp").fill(`${PHONE.slice(0, 3)} ${PHONE.slice(3, 6)} ${PHONE.slice(6)}`);
  await expect(form.getByRole("button", { name: "Avísame" })).toBeDisabled();
  await form.getByLabel(/Acepto que me escriban/).check();
  await form.getByRole("button", { name: "Avísame" }).click();
  await expect(page.getByTestId("avisame-listo")).toContainText(`${PRODUCT} (Grande)`);

  const alerts = await db.stockAlert.findMany({ where: { phone: PHONE } });
  expect(alerts).toMatchObject([{ productVariantId: grandeId, name: `Lupita Avísame ${STAMP}`, notifiedAt: null }]);
});

test("la ruta pública valida, no duplica y no acepta opciones con existencia", async ({ request }) => {
  const post = (data: Record<string, unknown>) =>
    request.post(`${PUBLIC}/api/tienda/avisame`, { data, headers: { "Content-Type": "application/json" } });
  // Repetido: responde bien, pero no se guarda dos veces.
  expect((await post({ variantId: grandeId, name: "Lupita", phone: PHONE, consent: true })).ok()).toBe(true);
  expect(await db.stockAlert.count({ where: { phone: PHONE } })).toBe(1);
  // Sin permiso.
  const noConsent = await post({ variantId: grandeId, name: "Lupita", phone: PHONE, consent: false });
  expect(noConsent.status()).toBe(400);
  expect((await noConsent.json()).error).toMatch(/Acepta/);
  // Hay existencia.
  const inStock = await post({ variantId: chicoId, name: "Lupita", phone: PHONE, consent: true });
  expect((await inStock.json()).error).toMatch(/Ya hay/);
  // Teléfono inválido.
  const badPhone = await post({ variantId: grandeId, name: "Lupita", phone: "123", consent: true });
  expect((await badPhone.json()).error).toMatch(/10 dígitos/);
  // Bot (campo trampa): responde bien y no guarda.
  expect((await post({ variantId: grandeId, name: "Bot", phone: `36${STAMP}`, consent: true, website: "spam" })).ok()).toBe(true);
  expect(await db.stockAlert.count({ where: { phone: `36${STAMP}` } })).toBe(0);
  // Las Server Actions siguen bloqueadas en la puerta pública.
  const action = await request.post(`${PUBLIC}/api/tienda/avisame`, {
    data: {},
    headers: { "Content-Type": "application/json", "Next-Action": "x" },
  });
  expect(action.status()).toBe(404);
});

test("Clientes → Avísame: esperando, ya llegó, avisar y resultados", async ({ page }) => {
  await loginAdmin(page);
  await page.goto("/clientes/avisame");
  await expect(page.getByTestId("avisame-esperando").getByRole("row", { name: new RegExp(`${PRODUCT} · Grande`) })).toContainText("1");
  await expect(page.getByTestId("avisame-row").filter({ hasText: PRODUCT })).toHaveCount(0);

  // Llega la mercancía.
  await db.inventoryStock.update({
    where: { ingredientId_stockLocationId: { ingredientId: grandeStockId, stockLocationId: LOCATION } },
    data: { quantity: 4 },
  });
  await page.reload();
  const row = page.getByTestId("avisame-row").filter({ hasText: PRODUCT });
  await expect(row).toContainText(`Lupita Avísame ${STAMP}`);
  await expect(row).toContainText(`Hola Lupita, ya tenemos ${PRODUCT} · Grande en`);
  const link = row.getByRole("link", { name: "Avisar por WhatsApp" });
  await expect(link).toHaveAttribute("href", new RegExp(`^https://wa\\.me/52${PHONE}\\?text=`));
  await link.evaluate((a) => a.removeAttribute("target"));
  await page.route("https://wa.me/**", (route) => route.fulfill({ status: 200, body: "ok" }));
  await link.click();
  await expect
    .poll(async () => (await db.stockAlert.findFirstOrThrow({ where: { phone: PHONE } })).notifiedHow)
    .toBe("A_MANO");

  // Compra en línea esa opción: cuenta en resultados.
  await db.onlineOrder.create({
    data: {
      folio: `AV-${STAMP}`,
      name: "Lupita",
      phone: PHONE,
      fulfillment: "RECOGER",
      subtotal: 320,
      items: { create: { productVariantId: grandeId, quantity: 1, unitPrice: 320, productName: PRODUCT, variantName: "Grande" } },
    },
  });
  await page.goto("/clientes/avisame");
  await expect(page.getByTestId("avisame-row").filter({ hasText: PRODUCT })).toHaveCount(0);
  // Otras pruebas pudieron dejar avisos: se compara contra la base.
  const results = page.getByTestId("avisame-resultados");
  await expect(results.getByText("Avisados")).toBeVisible();
  const notified = await db.stockAlert.count({ where: { notifiedAt: { not: null } } });
  await expect(results.locator("dd").first()).toHaveText(String(notified));
  await expect(results.locator("dd").nth(1)).not.toHaveText(/^0/);
});

test("quitar un aviso sin mandarlo", async ({ page }) => {
  const other = `37${STAMP}`;
  await db.stockAlert.create({ data: { productVariantId: grandeId, phone: other, name: `Pepe Avísame ${STAMP}` } });
  await loginAdmin(page);
  await page.goto("/clientes/avisame");
  const row = page.getByTestId("avisame-row").filter({ hasText: `Pepe Avísame ${STAMP}` });
  await row.getByRole("button", { name: "Quitar" }).click();
  await expect(page.getByText(`Aviso de Pepe Avísame ${STAMP} quitado.`)).toBeVisible();
  await expect.poll(async () => !!(await db.stockAlert.findFirstOrThrow({ where: { phone: other } })).cancelledAt).toBe(true);
});
