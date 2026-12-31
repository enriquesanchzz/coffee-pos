import { expect, test, type Page } from "@playwright/test";
import { db, loginAdmin, addFromProduct } from "./helpers";
import { PUBLIC_PORT } from "../playwright.config";

// Ofertas relámpago (lib/flash-sales.ts, lib/flash-offers.ts): Administración
// pone un % por tiempo limitado con tope de piezas; la tienda muestra precio
// tachado y cuenta regresiva; el pedido guarda el precio de oferta y, al
// llegar al tope, el producto vuelve a su precio.
const PUBLIC = `http://127.0.0.1:${PUBLIC_PORT}`;
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const BRANCH = "branch-principal";
const LOCATION = "stock-branch-principal";
const PRODUCT_A = `Collar Relámpago ${STAMP}`;
const PRODUCT_B = `Cama Relámpago ${STAMP}`;
const OFFER = `Navidad peluda ${STAMP}`;

const ids: Record<string, { productId: string; variantId: string }> = {};
let storeBefore = { onlineStoreEnabled: false, storePickupEnabled: false };

test.describe.configure({ mode: "serial" });

async function makeProduct(name: string, price: number, categoryId: string, stockCategoryId: string) {
  const product = await db.product.create({
    data: {
      name,
      categoryId,
      type: "REVENTA_DIRECTA",
      isPerishable: false,
      variants: { create: [{ name: "Única", price }] },
      branchProducts: { create: { branchId: BRANCH } },
    },
    include: { variants: true },
  });
  const item = await db.ingredient.create({
    data: { name, categoryId: stockCategoryId, kind: "ATOMICO", baseUnit: "PIEZA", purchaseUnit: "PIEZA" },
  });
  await db.productVariant.update({ where: { id: product.variants[0].id }, data: { stockItemId: item.id } });
  await db.inventoryStock.create({ data: { ingredientId: item.id, stockLocationId: LOCATION, quantity: 6 } });
  return { productId: product.id, variantId: product.variants[0].id };
}

async function createOffer(page: Page, opts: { name: string; percent: string; limit?: string; product: string }) {
  await page.goto("/promociones/relampago");
  const form = page.getByTestId("oferta-form");
  await form.getByLabel("Nombre (se ve en la tienda)").fill(opts.name);
  await form.getByLabel("Descuento (%)").fill(opts.percent);
  if (opts.limit) await form.getByLabel("Piezas en oferta por producto (opcional)").fill(opts.limit);
  await form.getByLabel("Buscar producto para la oferta").fill(opts.product);
  await form.getByRole("checkbox", { name: new RegExp(opts.product) }).check();
  await form.getByRole("button", { name: "Crear oferta" }).click();
}

function order(page: Page, variantId: string, quantity: number, n: number) {
  return page.request.post(`${PUBLIC}/api/tienda/pedido`, {
    headers: { "cf-connecting-ip": `10.71.${STAMP.slice(-2)}.${n}` },
    data: {
      items: [{ variantId, quantity }],
      fulfillment: "RECOGER",
      name: "Rosa Oferta",
      phone: `39${STAMP}`,
      privacyAccepted: true,
    },
  });
}

test.beforeAll(async () => {
  const branch = await db.branch.findUniqueOrThrow({ where: { id: BRANCH } });
  storeBefore = { onlineStoreEnabled: branch.onlineStoreEnabled, storePickupEnabled: branch.storePickupEnabled };
  await db.branch.update({ where: { id: BRANCH }, data: { onlineStoreEnabled: true, storePickupEnabled: true } });
  const category = await db.productCategory.create({ data: { name: `Paseo Relámpago ${STAMP}`, businessUnit: "PET_SHOP" } });
  const stockCategory = await db.ingredientCategory.upsert({ where: { name: "Pet Shop" }, update: {}, create: { name: "Pet Shop" } });
  ids.a = await makeProduct(PRODUCT_A, 200, category.id, stockCategory.id);
  ids.b = await makeProduct(PRODUCT_B, 500, category.id, stockCategory.id);
});

test.afterAll(async () => {
  // Que la oferta de prueba no se quede en otras pruebas de la tienda.
  await db.flashSale.updateMany({ where: { name: { contains: STAMP }, cancelledAt: null }, data: { cancelledAt: new Date() } });
  await db.branch.update({ where: { id: BRANCH }, data: storeBefore });
});

test("Administración crea una oferta relámpago con tope de piezas", async ({ page }) => {
  await loginAdmin(page);
  await page.goto("/promociones");
  await page.getByRole("link", { name: "Ofertas relámpago (tienda)" }).click();
  await expect(page.getByRole("heading", { name: "Ofertas relámpago", level: 1 })).toBeVisible();

  // Sin productos no se crea.
  const form = page.getByTestId("oferta-form");
  await form.getByLabel("Nombre (se ve en la tienda)").fill(OFFER);
  await form.getByRole("button", { name: "Crear oferta" }).click();
  await expect(page.getByText("Elige al menos un producto.")).toBeVisible();

  await createOffer(page, { name: OFFER, percent: "25", limit: "2", product: PRODUCT_A });
  await expect(page.getByText(`Oferta "${OFFER}" creada.`)).toBeVisible();
  const sale = await db.flashSale.findFirstOrThrow({ where: { name: OFFER }, include: { products: true } });
  expect(sale).toMatchObject({ discountPercent: 25, unitLimit: 2, cancelledAt: null });
  expect(sale.products.map((p) => p.productId)).toEqual([ids.a.productId]);
  const row = page.getByTestId(`oferta-${sale.id}`);
  await expect(row).toContainText("En curso");
  await expect(row).toContainText("2 piezas en oferta por producto");

  // El mismo producto no puede estar en dos ofertas a la vez.
  await createOffer(page, { name: `Otra ${STAMP}`, percent: "10", product: PRODUCT_A });
  await expect(page.getByText(`${PRODUCT_A} ya está en la oferta "${OFFER}" en esas fechas.`)).toBeVisible();
});

test("la tienda muestra precio tachado, cuenta regresiva y piezas en oferta", async ({ page }) => {
  await page.goto(`${PUBLIC}/tienda`);
  const row = page.getByTestId("ofertas-relampago");
  await expect(row.getByRole("heading", { name: "Ofertas relámpago" })).toBeVisible();
  const card = row.getByTestId("tarjeta-producto").filter({ hasText: PRODUCT_A });
  await expect(card).toContainText("−25%");
  await expect(card.locator("s")).toHaveText(/Antes\s*\$200$/);
  await expect(card).toContainText("$150");
  await expect(card.getByTestId("tarjeta-oferta")).toContainText("Quedan 2 en oferta");
  await expect(card.getByTestId("cuenta-regresiva")).toContainText(/Termina en (\d+ d )?\d\d:\d\d:\d\d/);
  // Lo de la fila no se repite al buscar: con búsqueda, la fila se va.
  await page.getByRole("searchbox", { name: "Buscar productos" }).fill(PRODUCT_B);
  await expect(page.getByTestId("ofertas-relampago")).toHaveCount(0);

  await page.goto(`${PUBLIC}/tienda/producto/${ids.a.productId}`);
  const banner = page.getByTestId("ficha-oferta");
  await expect(banner).toContainText(`${OFFER} · −25%`);
  await expect(banner).toContainText("Quedan 2 piezas en oferta");
  await expect(banner.getByTestId("cuenta-regresiva")).toBeVisible();
  const ld = JSON.parse((await page.locator('script[type="application/ld+json"]').first().textContent()) ?? "{}");
  expect(ld.offers[0].price).toBe("150.00");
  expect(new Date(ld.offers[0].priceValidUntil).getTime()).toBeGreaterThan(Date.now());

  // El carrito también lo cobra a precio de oferta.
  await addFromProduct(page);
  await page.goto(`${PUBLIC}/tienda/carrito`);
  await expect(page.getByTestId("carrito-oferta")).toContainText("Oferta relámpago −25%");
});

test("el pedido guarda el precio de oferta y respeta el tope", async ({ page }) => {
  const tooMany = await order(page, ids.a.variantId, 3, 1);
  expect(tooMany.status()).toBe(400);
  expect((await tooMany.json()).error).toContain(`De ${PRODUCT_A} quedan 2 piezas en oferta`);

  const ok = await order(page, ids.a.variantId, 2, 2);
  expect(ok.status()).toBe(200);
  const { folio } = await ok.json();
  const placed = await db.onlineOrder.findFirstOrThrow({ where: { folio }, include: { items: true } });
  expect(placed.subtotal.toNumber()).toBe(300);
  expect(placed.items[0].unitPrice.toNumber()).toBe(150);
  expect(placed.items[0].listPrice?.toNumber()).toBe(200);
  expect(placed.items[0].flashSaleId).not.toBeNull();

  // Tope alcanzado: el producto vuelve a su precio aunque la oferta siga.
  await page.goto(`${PUBLIC}/tienda/producto/${ids.a.productId}`);
  await expect(page.getByRole("heading", { name: PRODUCT_A })).toBeVisible();
  await expect(page.getByTestId("ficha-oferta")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Lo quiero · $200" })).toBeVisible();
  const regular = await order(page, ids.a.variantId, 1, 3);
  expect(regular.status()).toBe(200);
  const second = await db.onlineOrder.findFirstOrThrow({ where: { folio: (await regular.json()).folio }, include: { items: true } });
  expect(second.items[0].unitPrice.toNumber()).toBe(200);
  expect(second.items[0].flashSaleId).toBeNull();
});

test("Administración ve el resultado y cancela una oferta", async ({ page }) => {
  await loginAdmin(page);
  await page.goto("/promociones/relampago");
  const sale = await db.flashSale.findFirstOrThrow({ where: { name: OFFER } });
  const row = page.getByTestId(`oferta-${sale.id}`);
  await expect(row.getByTestId("oferta-resultado")).toHaveText("1 pedido · 2 piezas · $300.00 vendidos · $100.00 de descuento");
  await expect(row).toContainText("2 pedidas · tope alcanzado");

  const other = `Camas ${STAMP}`;
  await createOffer(page, { name: other, percent: "40", product: PRODUCT_B });
  await expect(page.getByText(`Oferta "${other}" creada.`)).toBeVisible();
  await page.goto(`${PUBLIC}/tienda/producto/${ids.b.productId}`);
  await expect(page.getByTestId("ficha-oferta")).toContainText("−40%");

  await page.goto("/promociones/relampago");
  const otherSale = await db.flashSale.findFirstOrThrow({ where: { name: other } });
  await page.getByTestId(`oferta-${otherSale.id}`).getByRole("button", { name: "Cancelar oferta" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Cancelar oferta" }).click();
  await expect(page.getByText(`Oferta "${other}" cancelada.`)).toBeVisible();
  await expect(page.getByTestId(`oferta-${otherSale.id}`)).toContainText("Cancelada");

  await page.goto(`${PUBLIC}/tienda/producto/${ids.b.productId}`);
  await expect(page.getByRole("heading", { name: PRODUCT_B })).toBeVisible();
  await expect(page.getByTestId("ficha-oferta")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Lo quiero · $500" })).toBeVisible();
});
