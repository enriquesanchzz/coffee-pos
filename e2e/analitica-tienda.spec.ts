import { expect, test } from "@playwright/test";
import { db, loginAdmin, addFromProduct } from "./helpers";
import { PUBLIC_PORT } from "../playwright.config";

// Analítica de la tienda (lib/store-analytics.ts): la visita desde internet
// se cuenta con su fuente, la ficha vista, lo agregado al carrito, lo buscado
// sin resultado y el pedido; lo que se abre desde la red del café no cuenta.
const PUBLIC = `http://127.0.0.1:${PUBLIC_PORT}`;
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const PRODUCT = `Pelota Analítica ${STAMP}`;
const SOURCE = `volante${STAMP}`;
const NOTHING = `zzqx${STAMP}`;
const BRANCH = "branch-principal";
const LOCATION = "stock-branch-principal";

let productId = "";
let variantId = "";
let sessionId = "";
let storeBefore = false;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  storeBefore = (await db.branch.findUniqueOrThrow({ where: { id: BRANCH } })).onlineStoreEnabled;
  await db.branch.update({ where: { id: BRANCH }, data: { onlineStoreEnabled: true } });
  const category = await db.productCategory.create({ data: { name: `Juguetes Analítica ${STAMP}`, businessUnit: "PET_SHOP" } });
  const product = await db.product.create({
    data: {
      name: PRODUCT,
      categoryId: category.id,
      type: "REVENTA_DIRECTA",
      isPerishable: false,
      variants: { create: [{ name: "Única", price: 90 }] },
      branchProducts: { create: { branchId: BRANCH } },
    },
    include: { variants: true },
  });
  productId = product.id;
  variantId = product.variants[0].id;
  const stockCategory = await db.ingredientCategory.upsert({ where: { name: "Pet Shop" }, update: {}, create: { name: "Pet Shop" } });
  const item = await db.ingredient.create({
    data: { name: PRODUCT, categoryId: stockCategory.id, kind: "ATOMICO", baseUnit: "PIEZA", purchaseUnit: "PIEZA" },
  });
  await db.productVariant.update({ where: { id: variantId }, data: { stockItemId: item.id } });
  await db.inventoryStock.create({ data: { ingredientId: item.id, stockLocationId: LOCATION, quantity: 10 } });
});

test.afterAll(async () => {
  await db.branch.update({ where: { id: BRANCH }, data: { onlineStoreEnabled: storeBefore } });
});

test("la visita desde internet se registra con su fuente, vistas, carrito y búsquedas", async ({ page }) => {
  await page.goto(`${PUBLIC}/tienda?utm_source=${SOURCE}`);
  await page.getByRole("searchbox", { name: "Buscar productos" }).fill(NOTHING);
  await expect(page.getByText(`No tenemos “${NOTHING}”.`)).toBeVisible();
  // Se cuenta cuando deja de escribir.
  await expect.poll(() => db.storeEvent.count({ where: { type: "BUSQUEDA", query: NOTHING } })).toBe(1);
  await page.getByRole("searchbox", { name: "Buscar productos" }).fill(PRODUCT);
  // Antes de filtrar, la portada puede mostrarlo en dos secciones.
  await expect(page.getByTestId("tarjeta-producto")).toHaveCount(1);
  await page.getByRole("link", { name: PRODUCT, exact: true }).click();
  await expect(page.getByRole("heading", { name: PRODUCT })).toBeVisible();
  await addFromProduct(page);

  sessionId = (await page.evaluate(() => sessionStorage.getItem("pdp-visita"))) ?? "";
  expect(sessionId).not.toBe("");
  await expect
    .poll(async () => (await db.storeEvent.findMany({ where: { sessionId }, select: { type: true } })).map((e) => e.type).sort())
    .toEqual(["AGREGAR_CARRITO", "BUSQUEDA", "BUSQUEDA", "VISITA", "VISTA_PRODUCTO"]);

  const visit = await db.storeEvent.findFirstOrThrow({ where: { sessionId, type: "VISITA" } });
  expect(visit.source).toBe(SOURCE[0].toUpperCase() + SOURCE.slice(1));
  const empty = await db.storeEvent.findFirstOrThrow({ where: { sessionId, type: "BUSQUEDA", query: NOTHING } });
  expect(empty.results).toBe(0);
  // Sin IP ni datos del cliente.
  expect(Object.keys(visit).sort()).toEqual(
    ["createdAt", "id", "orderId", "path", "productId", "query", "results", "sessionId", "source", "type", "visitorId"].sort()
  );

  // Recargar la ficha en la misma visita no cuenta doble.
  await page.reload();
  await expect(page.getByRole("heading", { name: PRODUCT })).toBeVisible();
  await page.waitForTimeout(500);
  expect(await db.storeEvent.count({ where: { sessionId, type: { in: ["VISITA", "VISTA_PRODUCTO"] } } })).toBe(2);

  // El pedido de esa visita (un pedido recién hecho, por su enlace público).
  const order = await db.onlineOrder.create({
    data: {
      folio: `PDP-AN${STAMP}`,
      fulfillment: "RECOGER",
      name: `Cliente Analítica ${STAMP}`,
      phone: `36${STAMP}`,
      subtotal: 90,
      items: { create: { productVariantId: variantId, productName: PRODUCT, variantName: "Única", unitPrice: 90, quantity: 1 } },
    },
  });
  const status = await page.evaluate(async (token) => {
    const res = await fetch("/api/tienda/evento", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "PEDIDO",
        visitorId: localStorage.getItem("pdp-visitante"),
        sessionId: sessionStorage.getItem("pdp-visita"),
        orderToken: token,
      }),
    });
    return res.status;
  }, order.publicToken);
  expect(status).toBe(204);
  await expect.poll(() => db.storeEvent.count({ where: { sessionId, type: "PEDIDO", orderId: order.id } })).toBe(1);
});

test("lo que se abre desde la red del café no cuenta", async ({ page }) => {
  await page.goto(`/tienda?utm_source=${SOURCE}local`);
  await expect(page.getByRole("searchbox", { name: "Buscar productos" })).toBeVisible();
  await page.waitForTimeout(800);
  expect(await db.storeEvent.count({ where: { source: { startsWith: `${SOURCE[0].toUpperCase()}${SOURCE.slice(1)}local` } } })).toBe(0);

  // Basura o tipos desconocidos: siempre 204 y nada guardado.
  const res = await page.request.post(`${PUBLIC}/api/tienda/evento`, {
    data: { type: "BORRAR", visitorId: "x", sessionId: "y" },
    headers: { "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) Chrome/131.0" },
  });
  expect(res.status()).toBe(204);
});

test("el reporte muestra fuentes, embudo y búsquedas sin resultado", async ({ page }) => {
  await loginAdmin(page);
  await page.goto("/reportes/tienda?dias=7");
  await expect(page.getByRole("heading", { name: "Tienda en línea" })).toBeVisible();
  await expect(page.getByTestId("analitica-fuentes").getByText(SOURCE[0].toUpperCase() + SOURCE.slice(1))).toBeVisible();
  const row = page.getByTestId(`embudo-${productId}`);
  await expect(row).toContainText(PRODUCT);
  await expect(row.locator("td").nth(1)).toHaveText("1");
  await expect(row.locator("td").nth(2)).toContainText("1");
  await expect(row.locator("td").nth(3)).toContainText("1");
  await expect(page.getByTestId("analitica-sin-resultado")).toContainText(`“${NOTHING}”`);
  // Está en el menú de Reportes.
  await expect(page.getByRole("link", { name: "Tienda en línea" })).toBeVisible();
});
