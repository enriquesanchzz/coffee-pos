import { expect, test } from "@playwright/test";
import { db, loginAdmin, onlyDeliveryZone } from "./helpers";
import { PUBLIC_PORT } from "../playwright.config";

// Entregas programadas (lib/delivery-schedule-shared.ts): la zona tiene días
// de reparto, el cliente elige el día al pedir, la tienda marca "No se pudo
// entregar" con motivo (el cliente lo ve), lo reprograma y lo ve en la hoja
// de ruta del día.
const PUBLIC = `http://127.0.0.1:${PUBLIC_PORT}`;
const BRANCH = "branch-principal";
const LOCATION = "stock-branch-principal";
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const ZONE = `Ruta ${STAMP}`;
const PRODUCT = `Plato Ruta ${STAMP}`;
const PHONE = `37${STAMP}`;

let variantId = "";
let productId = "";
let restoreZones: (() => Promise<void>) | null = null;
let branchBefore: Record<string, unknown> | null = null;

test.describe.configure({ mode: "serial" });

const WEEKDAYS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
async function nextDateText(key: string) {
  const [y, m, d] = key.split("-").map(Number);
  return `${WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${d} de ${MONTHS[m - 1]}`;
}

function addDays(key: string, days: number) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

test.beforeAll(async () => {
  const branch = await db.branch.findUniqueOrThrow({ where: { id: BRANCH } });
  branchBefore = {
    onlineStoreEnabled: branch.onlineStoreEnabled,
    storePickupEnabled: branch.storePickupEnabled,
    storeDeliveryEnabled: branch.storeDeliveryEnabled,
    storeFreeDeliveryFrom: branch.storeFreeDeliveryFrom,
    storeDeliveryCutoff: branch.storeDeliveryCutoff,
  };
  await db.branch.update({
    where: { id: BRANCH },
    data: { onlineStoreEnabled: true, storePickupEnabled: true, storeDeliveryEnabled: true, storeFreeDeliveryFrom: null },
  });
  restoreZones = await onlyDeliveryZone(ZONE, 40);
  const category = await db.productCategory.create({ data: { name: `Ruta E2E ${STAMP}`, businessUnit: "PET_SHOP" } });
  const product = await db.product.create({
    data: {
      name: PRODUCT,
      categoryId: category.id,
      type: "REVENTA_DIRECTA",
      isPerishable: false,
      variants: { create: [{ name: "Única", price: 160 }] },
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
  await db.deliveryZone.update({ where: { id: "zona-envio-principal" }, data: { deliveryDays: [] } });
  await restoreZones?.();
  await db.onlineOrder.updateMany({ where: { phone: PHONE, status: { in: ["NUEVO", "LISTO"] } }, data: { status: "CANCELADO", cancelReason: "Prueba" } });
  await db.product.updateMany({ where: { name: PRODUCT }, data: { isActive: false, showOnline: false } });
  if (branchBefore) await db.branch.update({ where: { id: BRANCH }, data: branchBefore as never });
});

test("Administración pone días de reparto a la zona y quita la entrega el mismo día", async ({ page }) => {
  await loginAdmin(page);
  await page.goto("/configuracion/envios");
  await page.getByLabel("Entregar el mismo día si piden antes de", { exact: false }).first().waitFor();
  // Sin entrega el mismo día: la primera fecha siempre es mañana.
  await page.getByRole("checkbox", { name: /Entregar el mismo día/ }).uncheck();
  await page.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(page.getByText("Guardado.").first()).toBeVisible();
  await expect.poll(async () => (await db.branch.findUniqueOrThrow({ where: { id: BRANCH } })).storeDeliveryCutoff).toBeNull();

  await page.getByRole("button", { name: `Editar ${ZONE}` }).click();
  const form = page.getByRole("form", { name: `Editar zona ${ZONE}` });
  for (const day of ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"]) {
    await form.getByRole("checkbox", { name: day, exact: true }).check();
  }
  await form.getByRole("button", { name: "Guardar zona" }).click();
  await expect(page.getByRole("listitem", { name: `Zona ${ZONE}` })).toContainText("Reparto: Todos los días");
  const zone = await db.deliveryZone.findUniqueOrThrow({ where: { id: "zona-envio-principal" } });
  expect(zone.deliveryDays).toEqual([0, 1, 2, 3, 4, 5, 6]);
});

test("el cliente elige qué día recibe su pedido", async ({ page }) => {
  await page.goto(`${PUBLIC}/tienda/producto/${productId}`);
  await page.evaluate((id) => {
    localStorage.setItem("pata-de-perro-carrito", JSON.stringify({ state: { lines: [{ variantId: id, quantity: 1 }] }, version: 0 }));
  }, variantId);
  await page.goto(`${PUBLIC}/tienda/carrito`);
  await page.getByRole("radio", { name: /Envío a domicilio/ }).check();
  const dates = page.getByRole("radiogroup", { name: "¿Qué día te lo llevamos?" });
  await expect(dates.getByRole("radio")).toHaveCount(6);
  await expect(dates.getByRole("radio").first()).toHaveAccessibleName(/^Mañana/);
  await page.getByLabel("Tu nombre").fill(`Cliente Ruta ${STAMP}`);
  await page.getByLabel("Teléfono (WhatsApp)").fill(PHONE);
  await page.getByLabel("Dirección de entrega").fill("Calle Ruta 9");
  await page.getByRole("button", { name: "Revisar pedido" }).click();
  await expect(page.getByText("Elige qué día quieres recibir tu pedido.").first()).toBeVisible();

  await dates.getByRole("radio").first().check();
  await page.getByRole("button", { name: "Revisar pedido" }).click();
  await expect(page.getByText(/Envío a domicilio: Calle Ruta 9\. Llega el mañana, /)).toBeVisible();
  await page.getByLabel(/acepto el/).check();
  await page.getByRole("button", { name: "Hacer pedido" }).click();
  await page.waitForURL(/\/tienda\/pedido\/[a-z0-9]+$/);
  await expect(page.getByTestId("pedido-fecha-entrega")).toContainText("Llega el mañana, ");

  const order = await db.onlineOrder.findFirstOrThrow({ where: { phone: PHONE } });
  expect(order.deliveryDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(order.deliveryZoneName).toBe(ZONE);
});

test("el servidor exige un día de reparto válido", async ({ request }) => {
  const placed = await db.onlineOrder.findFirstOrThrow({ where: { phone: PHONE } });
  const tomorrow = placed.deliveryDate!;
  const today = addDays(tomorrow, -1);
  const post = (deliveryDate: string | undefined, n: number) =>
    request.post(`${PUBLIC}/api/tienda/pedido`, {
      headers: { "cf-connecting-ip": `10.72.${STAMP.slice(-2)}.${n}` },
      data: {
        items: [{ variantId, quantity: 1 }],
        fulfillment: "ENVIO",
        name: "Cliente Ruta API",
        phone: PHONE,
        address: "Calle Ruta 10",
        deliveryDate,
        privacyAccepted: true,
      },
    });
  const missing = await post(undefined, 1);
  expect(missing.status()).toBe(400);
  expect((await missing.json()).error).toBe("Elige qué día quieres recibir tu pedido.");
  // Hoy ya no (sin entrega el mismo día) ni fuera del horizonte.
  for (const [date, n] of [[today, 2], [addDays(today, 30), 3]] as const) {
    const res = await post(date, n);
    expect(res.status()).toBe(400);
    expect((await res.json()).error).toBe(`Ya no podemos entregar ese día. El próximo día de entrega en ${ZONE} es el ${await nextDateText(tomorrow)}.`);
  }
});

test("la tienda marca que no se pudo entregar y lo reprograma", async ({ page }) => {
  const order = await db.onlineOrder.findFirstOrThrow({ where: { phone: PHONE } });
  const newDate = addDays(order.deliveryDate!, 1);
  await loginAdmin(page);
  await page.goto("/pedidos");
  const card = page.getByRole("listitem").filter({ hasText: order.folio });
  await expect(card.getByTestId("pedido-fecha")).toContainText("Entregar el mañana, ");
  await card.getByRole("button", { name: "Marcar listo para enviar" }).click();
  await expect(page.getByText(`${order.folio} listo.`)).toBeVisible();

  await card.getByRole("button", { name: "No se pudo entregar" }).click();
  const fail = page.getByRole("dialog", { name: `No se pudo entregar ${order.folio}` });
  await fail.getByRole("button", { name: "No había nadie para recibirlo" }).click();
  await expect(fail.getByRole("textbox", { name: "Motivo" })).toHaveValue("No había nadie para recibirlo");
  await fail.getByRole("button", { name: "Guardar" }).click();
  await expect(card.getByText("No se pudo entregar: No había nadie para recibirlo")).toBeVisible();
  await expect(card.getByRole("link", { name: "Acordar otro día por WhatsApp" })).toBeVisible();
  let saved = await db.onlineOrder.findUniqueOrThrow({ where: { id: order.id } });
  expect(saved.deliveryAttempts).toBe(1);
  expect(saved.status).toBe("LISTO");

  // El cliente ve el motivo en su pedido.
  const customer = await page.context().newPage();
  await customer.goto(`${PUBLIC}/tienda/pedido/${order.publicToken}`);
  await expect(customer.getByTestId("pedido-no-entregado")).toContainText("No pudimos entregar tu pedido: No había nadie para recibirlo");
  await customer.close();

  await card.getByRole("button", { name: "Reprogramar entrega" }).click();
  const reschedule = page.getByRole("dialog", { name: `Entrega de ${order.folio}` });
  await reschedule.getByLabel("Fecha de entrega").fill(newDate);
  await reschedule.getByRole("button", { name: "Guardar fecha" }).click();
  await expect(card.getByText("1 intento de entrega fallido")).toBeVisible();
  saved = await db.onlineOrder.findUniqueOrThrow({ where: { id: order.id } });
  expect(saved.deliveryDate).toBe(newDate);
  expect(saved.deliveryFailedAt).toBeNull();
  expect(saved.deliveryFailReason).toBeNull();
});

test("la hoja de ruta del día agrupa por zona con lo que hay que cobrar", async ({ page }) => {
  const order = await db.onlineOrder.findFirstOrThrow({ where: { phone: PHONE } });
  await loginAdmin(page);
  await page.goto("/pedidos");
  await page.getByRole("link", { name: "Hoja de ruta" }).click();
  await expect(page.getByTestId("ruta-fecha")).toContainText("Hoja de ruta: hoy, ");
  await page.goto(`/pedidos/ruta?fecha=${order.deliveryDate}`);
  const zone = page.getByRole("region", { name: `Zona ${ZONE}` });
  const stop = zone.getByTestId("ruta-parada").filter({ hasText: order.folio });
  await expect(stop).toContainText("Calle Ruta 9");
  await expect(stop).toContainText(`Cobrar $${order.subtotal.plus(order.deliveryFee).toFixed(2)}`);
  await expect(stop).toContainText(`Tel. ${PHONE}`);
  await page.getByRole("link", { name: "← Día anterior" }).click();
  await expect(page.getByTestId("ruta-parada").filter({ hasText: order.folio })).toHaveCount(0);
});
