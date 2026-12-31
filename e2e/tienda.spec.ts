import { expect, test, type Page } from "@playwright/test";
import { db, loginAdmin, loginPin, onlyDeliveryZone, payExactCash, PIN, addFromProduct, openFold } from "./helpers";
import { PUBLIC_PORT } from "../playwright.config";

// Tienda en línea (Pet Shop) por la puerta pública: configuración, pedido
// con envío, apartado de piezas, cobro en caja y cancelación.
const PUBLIC = `http://127.0.0.1:${PUBLIC_PORT}`;
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const PRODUCT = `Collar E2E ${STAMP}`;
const PHONE = `34${STAMP}`;
const BRANCH = "branch-principal";
const LOCATION = "stock-branch-principal";

let productId = "";
let chicoId = "";
let chicoStockId = "";
let restoreZones: () => Promise<void> = async () => {};

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  // Una sola zona: el carrito la elige sola. Su costo se cambia abajo en Envíos.
  restoreZones = await onlyDeliveryZone("Centro y colonias cercanas", 30);
  await db.branch.updateMany({ data: { storeDeliveryEnabled: true } });
  const category = await db.productCategory.create({ data: { name: `Accesorios E2E ${STAMP}`, businessUnit: "PET_SHOP" } });
  const product = await db.product.create({
    data: {
      name: PRODUCT,
      categoryId: category.id,
      type: "REVENTA_DIRECTA",
      isPerishable: false,
      onlineDescription: "Collar de nylon ajustable.",
      variants: { create: [{ name: "Chico", price: 150 }, { name: "Grande", price: 200 }] },
      branchProducts: { create: { branchId: BRANCH } },
    },
    include: { variants: true },
  });
  productId = product.id;
  const stockCategory = await db.ingredientCategory.upsert({ where: { name: "Pet Shop" }, update: {}, create: { name: "Pet Shop" } });
  for (const variant of product.variants) {
    const item = await db.ingredient.create({
      data: {
        name: `${PRODUCT} — ${variant.name}`,
        categoryId: stockCategory.id,
        kind: "ATOMICO",
        baseUnit: "PIEZA",
        purchaseUnit: "PIEZA",
      },
    });
    await db.productVariant.update({ where: { id: variant.id }, data: { stockItemId: item.id } });
    await db.inventoryStock.create({
      data: { ingredientId: item.id, stockLocationId: LOCATION, quantity: variant.name === "Chico" ? 3 : 0 },
    });
    if (variant.name === "Chico") {
      chicoId = variant.id;
      chicoStockId = item.id;
    }
  }
});

test.afterAll(async () => {
  await db.branch.updateMany({ data: { onlineStoreEnabled: false } });
  await restoreZones();
});

test("Administración abre la tienda con envío local", async ({ page }) => {
  await loginAdmin(page);
  await page.goto("/configuracion/sitio-web");
  await page.getByLabel("Tienda abierta").check();
  await expect(page.getByText("1 zona activa")).toBeVisible();
  const card = page.locator("section, div").filter({ has: page.getByLabel("Tienda abierta") }).last();
  await card.getByRole("button", { name: "Guardar" }).click();
  await expect.poll(async () => (await db.branch.findFirstOrThrow()).onlineStoreEnabled).toBe(true);

  // Costo de la zona y envío gratis, en Envíos.
  await page.getByRole("link", { name: "Envíos" }).first().click();
  await expect(page).toHaveURL(/\/configuracion\/envios$/);
  // El envío gratis es de cada zona.
  await page.getByRole("button", { name: "Editar Centro y colonias cercanas" }).click();
  await page.getByLabel("Costo de envío ($)").fill("40");
  await page.getByLabel("Envío gratis desde ($, opcional)").fill("500");
  await page.getByRole("button", { name: "Guardar zona" }).click();
  await expect(page.getByRole("listitem", { name: "Zona Centro y colonias cercanas" })).toContainText("$40.00");
  await expect(page.getByRole("listitem", { name: "Zona Centro y colonias cercanas" })).toContainText("gratis desde $500.00");
  await expect.poll(async () => (await db.deliveryZone.findFirstOrThrow({ where: { variantId: "tienda-envio-variante" } })).freeFrom?.toNumber()).toBe(500);
  const delivery = await db.productVariant.findUniqueOrThrow({ where: { id: "tienda-envio-variante" } });
  expect(delivery.price.toNumber()).toBe(40);
});

test("el cliente pide con envío y ve su pedido", async ({ page }) => {
  await page.goto(`${PUBLIC}/`);
  await expect(page).toHaveURL(/\/tienda$/);
  await page.getByRole("searchbox", { name: "Buscar productos" }).fill(PRODUCT);
  // Antes de filtrar, la portada puede mostrarlo en dos secciones.
  await expect(page.getByTestId("tarjeta-producto")).toHaveCount(1);
  await page.getByRole("link", { name: PRODUCT, exact: true }).click();
  await expect(page.getByRole("heading", { name: PRODUCT })).toBeVisible();
  await openFold(page, "Más detalles");
  await expect(page.getByText("Collar de nylon ajustable.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Grande · agotado" })).toBeVisible();
  // No se dice cuántas hay.
  await expect(page.getByText(/Quedan|Última pieza|Disponible/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Seguir viendo" })).toBeVisible();
  // En computadora, "Lo quiero" abre el cajón: ahí sube la cantidad y pide.
  const cart = await addFromProduct(page);
  await cart.getByRole("button", { name: `Agregar uno de ${PRODUCT}` }).click();
  await expect(cart.getByTestId("carrito-total")).toContainText("Total con envío");
  await expect(cart.getByTestId("carrito-total")).toContainText("$340");
  await cart.getByRole("link", { name: "Pedir" }).click();
  await expect(page.getByRole("heading", { name: "Tu pedido" })).toBeVisible();
  await page.getByRole("radio", { name: /Envío a domicilio/ }).check();
  await expect(page.getByText("Entregamos en Centro y colonias cercanas.")).toBeVisible();
  await page.getByLabel("Tu nombre").fill(`Cliente Tienda ${STAMP}`);
  await page.getByLabel("Tu WhatsApp").fill(PHONE);
  await page.getByLabel("Calle, número y colonia").fill("Calle Uno 123, Centro");
  await expect(page.getByTestId("pedir-total")).toContainText("$340");

  // Sin aceptar el aviso no se envía, y lo escrito sigue ahí.
  await page.getByRole("button", { name: "Hacer pedido · $340" }).click();
  await expect(page.getByText("Acéptalos para pedir.")).toBeVisible();
  await expect(page.getByLabel(/Acepto el/)).toBeFocused();
  await expect(page.getByLabel("Calle, número y colonia")).toHaveValue("Calle Uno 123, Centro");
  await page.getByLabel(/Acepto el/).check();
  await page.getByRole("button", { name: "Hacer pedido" }).click();
  await expect(page.getByText("Estamos preparando tu pedido…")).toBeVisible();

  await page.waitForURL(/\/tienda\/pedido\/[a-z0-9]+$/);
  await expect(page.getByText(/^Pedido PDP-\d+ · /)).toBeVisible();
  await expect(page.getByText("Recibido (hecho)")).toBeAttached();

  const order = await db.onlineOrder.findFirstOrThrow({ where: { phone: PHONE }, include: { items: true, customer: true } });
  expect(order.status).toBe("NUEVO");
  expect(order.fulfillment).toBe("ENVIO");
  expect(order.deliveryFee.toNumber()).toBe(40);
  expect(order.deliveryZoneName).toBe("Centro y colonias cercanas");
  expect(order.items).toMatchObject([{ productVariantId: chicoId, quantity: 2 }]);
  expect(order.customer?.source).toBe("WEB");

  // El carrito se vació y las 2 piezas quedaron apartadas: queda 1.
  await page.goto(`${PUBLIC}/tienda/producto/${productId}`);
  await expectOnlyOne(page);
});

// Queda una: se agrega una vez y ya no se puede otra.
async function expectOnlyOne(page: Page) {
  const cart = await addFromProduct(page);
  await expect(cart.getByRole("button", { name: `Quitar ${PRODUCT}` })).toBeVisible();
  await expect(cart.getByRole("button", { name: `Agregar uno de ${PRODUCT}` })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("link", { name: "Ya está en tu carrito" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Lo quiero/ })).toHaveCount(0);
}

test("no deja pedir más de lo disponible", async ({ request }) => {
  const res = await request.post(`${PUBLIC}/api/tienda/pedido`, {
    data: {
      items: [{ variantId: chicoId, quantity: 2 }],
      fulfillment: "RECOGER",
      name: "Otra Persona",
      phone: "3411112222",
      privacyAccepted: true,
    },
  });
  expect(res.status()).toBe(400);
  expect((await res.json()).error).toContain("solo quedan 1");
});

test("en caja: marcar listo, cobrar y queda entregado", async ({ page }) => {
  const order = await db.onlineOrder.findFirstOrThrow({ where: { phone: PHONE } });
  await loginPin(page, PIN.luis);
  await page.goto("/pedidos");
  const card = page.locator("li").filter({ hasText: order.folio });
  await card.getByRole("button", { name: "Marcar listo para enviar" }).click();
  await expect.poll(async () => (await db.onlineOrder.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("LISTO");
  const whatsapp = card.getByRole("link", { name: "Avisar que está listo" });
  await expect.poll(async () => decodeURIComponent((await whatsapp.getAttribute("href")) ?? "")).toContain(`va en camino`);

  await card.getByRole("link", { name: "Cobrar en caja" }).click();
  await page.waitForURL(/\/pos$/);
  await expect(page.getByText(`Pedido ${order.folio}`).first()).toBeVisible();
  await expect(page.getByText(PRODUCT).first()).toBeVisible();
  await expect(page.getByText("Envío a domicilio").first()).toBeVisible();
  await payExactCash(page);

  const closed = await db.onlineOrder.findUniqueOrThrow({ where: { id: order.id }, include: { sale: true } });
  expect(closed.status).toBe("ENTREGADO");
  expect(closed.sale?.total.toNumber()).toBe(340);
  expect(closed.sale?.orderType).toBe("DOMICILIO");
  const stock = await db.inventoryStock.findFirstOrThrow({ where: { ingredientId: chicoStockId } });
  expect(stock.quantity.toNumber()).toBe(1);

  await page.goto(`${PUBLIC}/tienda/pedido/${closed.publicToken}`);
  await expect(page.getByText("En tu casa (hecho)")).toBeAttached();
});

test("cancelar un pedido libera las piezas y el cliente ve el motivo", async ({ page, request }) => {
  const res = await request.post(`${PUBLIC}/api/tienda/pedido`, {
    data: {
      items: [{ variantId: chicoId, quantity: 1 }],
      fulfillment: "RECOGER",
      name: `Cliente Tienda ${STAMP}`,
      phone: PHONE,
      privacyAccepted: true,
    },
  });
  expect(res.status()).toBe(200);
  const { publicToken, folio } = await res.json();

  await loginPin(page, PIN.luis);
  await page.goto("/pedidos");
  const card = page.locator("li").filter({ hasText: folio });
  await card.getByRole("button", { name: "Cancelar pedido" }).click();
  await page.getByLabel("Motivo").fill("No pasó a recogerlo");
  await page.getByRole("dialog").getByRole("button", { name: "Cancelar pedido" }).click();
  await expect.poll(async () => (await db.onlineOrder.findUniqueOrThrow({ where: { folio } })).status).toBe("CANCELADO");

  await page.goto(`${PUBLIC}/tienda/pedido/${publicToken}`);
  await expect(page.getByText("Pedido cancelado")).toBeVisible();
  await expect(page.getByText("No se te cobró nada")).toBeVisible();
  await expect(page.getByText(/No pasó a recogerlo/)).toBeVisible();
  await page.goto(`${PUBLIC}/tienda/producto/${productId}`);
  await expectOnlyOne(page);
});

test("la tienda no manda ajustes privados", async ({ request }) => {
  const branch = await db.branch.findFirstOrThrow();
  const before = { wifiPassword: branch.wifiPassword, rfc: branch.rfc };
  await db.branch.update({ where: { id: branch.id }, data: { wifiPassword: "WIFI-SECRETO-E2E", rfc: "XEXX010101000" } });
  try {
    for (const path of ["/tienda", "/tienda/carrito", `/tienda/producto/${productId}`]) {
      const res = await request.get(`${PUBLIC}${path}`);
      expect(res.status(), path).toBe(200);
      const html = await res.text();
      expect(html, path).not.toContain("WIFI-SECRETO-E2E");
      expect(html, path).not.toContain("XEXX010101000");
    }
    // Las pantallas del equipo no se ven desde internet.
    expect((await request.get(`${PUBLIC}/pedidos`)).status()).toBe(404);
  } finally {
    await db.branch.update({ where: { id: branch.id }, data: before });
  }
});

test("Administración apaga 'Recoger en tienda' y el cliente solo ve envío", async ({ page }) => {
  await loginAdmin(page);
  await page.goto("/configuracion/sitio-web");
  await page.getByLabel(/Recoger en tienda/).uncheck();
  const card = page.locator("section, div").filter({ has: page.getByLabel("Tienda abierta") }).last();
  await card.getByRole("button", { name: "Guardar" }).click();
  await expect.poll(async () => (await db.branch.findFirstOrThrow()).storePickupEnabled).toBe(false);
  try {
    await page.goto(`${PUBLIC}/tienda/producto/${productId}`);
    await openFold(page, "Entrega y pago");
    await expect(page.getByText("A domicilio")).toBeVisible();
    await expect(page.getByText("Recoge en tienda")).toHaveCount(0);

    await page.evaluate((id) => {
      localStorage.setItem("pata-de-perro-carrito", JSON.stringify({ state: { lines: [{ variantId: id, quantity: 1 }] }, version: 0 }));
    }, chicoId);
    await page.goto(`${PUBLIC}/tienda/carrito?pedir=1`);
    await expect(page.getByText("Entregamos en Centro y colonias cercanas.")).toBeVisible();
    await expect(page.getByRole("radio", { name: /Recoger en tienda/ })).toHaveCount(0);
  } finally {
    await db.branch.updateMany({ data: { storePickupEnabled: true } });
  }
});
