import { expect, test } from "@playwright/test";
import { addProduct, db, loginAdmin, loginPin, payExactCash, pickOption, PIN, openFold, continueOrder } from "./helpers";
import { PUBLIC_PORT } from "../playwright.config";

// Envío por zonas (Administración → Envíos): alta y edición de zonas, el
// cliente elige su zona en el carrito, la caja cobra el envío de la zona
// (en un pedido en línea y a mano en una venta a domicilio), apagar una zona
// y que el producto de sistema no se vea en Productos ni en la caja.
const PUBLIC = `http://127.0.0.1:${PUBLIC_PORT}`;
const BRANCH = "branch-principal";
const LOCATION = "stock-branch-principal";
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const NORTE = `Norte ${STAMP}`;
const SUR = `Sur ${STAMP}`;
const PRODUCT = `Correa Zonas ${STAMP}`;
const PHONE = `35${STAMP}`;

let variantId = "";
let branchBefore: { onlineStoreEnabled: boolean; storePickupEnabled: boolean; storeDeliveryEnabled: boolean } | null = null;

let zonesFreeBefore: { id: string; freeFrom: unknown }[] = [];

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const branch = await db.branch.findUniqueOrThrow({ where: { id: BRANCH } });
  branchBefore = {
    onlineStoreEnabled: branch.onlineStoreEnabled,
    storePickupEnabled: branch.storePickupEnabled,
    storeDeliveryEnabled: branch.storeDeliveryEnabled,
  };
  await db.branch.update({
    where: { id: BRANCH },
    data: { onlineStoreEnabled: true, storePickupEnabled: true, storeDeliveryEnabled: true },
  });
  // Sin envío gratis en las zonas de antes: cada prueba pone el suyo.
  zonesFreeBefore = await db.deliveryZone.findMany({ select: { id: true, freeFrom: true } });
  await db.deliveryZone.updateMany({ data: { freeFrom: null } });
  const category = await db.productCategory.create({ data: { name: `Zonas E2E ${STAMP}`, businessUnit: "PET_SHOP" } });
  const product = await db.product.create({
    data: {
      name: PRODUCT,
      categoryId: category.id,
      type: "REVENTA_DIRECTA",
      isPerishable: false,
      variants: { create: [{ name: "Única", price: 200 }] },
      branchProducts: { create: { branchId: BRANCH } },
    },
    include: { variants: true },
  });
  variantId = product.variants[0].id;
  const stockCategory = await db.ingredientCategory.upsert({ where: { name: "Pet Shop" }, update: {}, create: { name: "Pet Shop" } });
  const item = await db.ingredient.create({
    data: { name: `${PRODUCT} — Única`, categoryId: stockCategory.id, kind: "ATOMICO", baseUnit: "PIEZA", purchaseUnit: "PIEZA" },
  });
  await db.productVariant.update({ where: { id: variantId }, data: { stockItemId: item.id } });
  await db.inventoryStock.create({ data: { ingredientId: item.id, stockLocationId: LOCATION, quantity: 10 } });
});

test.afterAll(async () => {
  const zones = await db.deliveryZone.findMany({ where: { name: { in: [NORTE, SUR] } } });
  await db.deliveryZone.deleteMany({ where: { id: { in: zones.map((z) => z.id) } } });
  await db.productVariant.updateMany({ where: { id: { in: zones.map((z) => z.variantId) } }, data: { isActive: false } });
  await db.product.updateMany({ where: { name: PRODUCT }, data: { isActive: false, showOnline: false } });
  if (branchBefore) await db.branch.update({ where: { id: BRANCH }, data: branchBefore as never });
  for (const z of zonesFreeBefore) {
    await db.deliveryZone.updateMany({ where: { id: z.id }, data: { freeFrom: z.freeFrom as never } });
  }
});

test("Administración agrega zonas con su costo y colonias", async ({ page }) => {
  await loginAdmin(page);
  await page.goto("/configuracion/envios");
  await expect(page.getByRole("heading", { name: "Envíos" })).toBeVisible();

  for (const [name, fee, area, freeFrom] of [
    [NORTE, "50", "Colonia Norte, Las Lomas", ""],
    [SUR, "70", "", "150"],
  ] as const) {
    await page.getByRole("button", { name: "Agregar zona" }).click();
    const form = page.getByRole("form", { name: "Zona nueva" });
    await form.getByLabel("Nombre de la zona").fill(name);
    await form.getByLabel("Costo de envío ($)").fill(fee);
    if (area) await form.getByLabel("Colonias que cubre (opcional)").fill(area);
    if (freeFrom) await form.getByLabel("Envío gratis desde ($, opcional)").fill(freeFrom);
    await form.getByRole("button", { name: "Agregar zona" }).click();
    await expect(page.getByRole("listitem", { name: `Zona ${name}` })).toContainText(`$${fee}.00`);
    await expect(page.getByRole("listitem", { name: `Zona ${name}` })).toContainText(
      freeFrom ? `gratis desde $${freeFrom}.00` : "sin envío gratis"
    );
  }

  // Nombre repetido.
  await page.getByRole("button", { name: "Agregar zona" }).click();
  const form = page.getByRole("form", { name: "Zona nueva" });
  await form.getByLabel("Nombre de la zona").fill(NORTE.toUpperCase());
  await form.getByLabel("Costo de envío ($)").fill("10");
  await form.getByRole("button", { name: "Agregar zona" }).click();
  await expect(form.getByText(`Ya hay una zona "${NORTE.toUpperCase()}".`)).toBeVisible();
  await form.getByRole("button", { name: "Cancelar" }).click();

  // Cada zona es una variante oculta de "Envío a domicilio" con su precio.
  const norte = await db.deliveryZone.findFirstOrThrow({ where: { name: NORTE }, include: { variant: true } });
  expect(norte.area).toBe("Colonia Norte, Las Lomas");
  expect(norte.variant.productId).toBe("tienda-envio-producto");
  expect(norte.variant.price.toNumber()).toBe(50);
});

test("el cliente elige su zona y paga el envío de esa zona", async ({ page }) => {
  await page.goto(`${PUBLIC}/tienda/producto/${(await db.productVariant.findUniqueOrThrow({ where: { id: variantId } })).productId}`);
  await openFold(page, "Entrega y pago");
  await expect(page.getByText(/Envío desde \$/)).toBeVisible();
  await page.evaluate((id) => {
    localStorage.setItem("pata-de-perro-carrito", JSON.stringify({ state: { lines: [{ variantId: id, quantity: 1 }] }, version: 0 }));
  }, variantId);
  await page.goto(`${PUBLIC}/tienda/carrito?pedir=1`);
  await page.getByRole("button", { name: /Envío a domicilio/ }).click();
  await expect(page.getByTestId("pedir-avance")).toContainText("Total sin envío");
  await continueOrder(page);
  await expect(page.getByText("Elige tu zona de entrega.").first()).toBeVisible();

  const zones = page.getByRole("group", { name: "¿En qué zona estás?" });
  await zones.getByRole("button", { name: new RegExp(SUR) }).click();
  // Las que no eligió se cierran; "Cambiar" las regresa.
  await expect(page.getByText(new RegExp(NORTE))).toHaveCount(0);
  await expect(page.getByTestId("order-zone-elegido")).toContainText(SUR);
  await page.getByRole("button", { name: "Cambiar: ¿En qué zona estás?" }).click();
  await zones.getByRole("button", { name: new RegExp(NORTE) }).click();
  await expect(page.getByText(new RegExp(SUR))).toHaveCount(0);
  // El aviso de arriba se va al corregir el único campo marcado.
  await expect(page.getByText("Revisa el campo marcado.")).toHaveCount(0);
  await expect(page.getByText("Colonia Norte, Las Lomas · Envío $50")).toBeVisible();
  await continueOrder(page);
  await page.getByLabel("Tu nombre").fill(`Cliente Zonas ${STAMP}`);
  await page.getByLabel("Tu WhatsApp").fill(PHONE);
  await page.getByLabel("Calle, número y colonia").fill("Calle Norte 5");
  await continueOrder(page);
  await expect(page.getByTestId("pedir-total")).toContainText("$250");
  await page.getByLabel(/Acepto el/).check();
  await page.getByRole("button", { name: "Hacer pedido" }).click();
  await page.waitForURL(/\/tienda\/pedido\/[a-z0-9]+$/);
  await expect(page.getByText(`Te lo llevamos a: Calle Norte 5 (${NORTE})`)).toBeVisible();
  await expect(page.getByTestId("pedido-total")).toHaveText("Al recibir pagas$250");

  const order = await db.onlineOrder.findFirstOrThrow({ where: { phone: PHONE } });
  expect(order.deliveryFee.toNumber()).toBe(50);
  expect(order.deliveryZoneName).toBe(NORTE);
});

test("el envío gratis es de cada zona", async ({ page }) => {
  const productId = (await db.productVariant.findUniqueOrThrow({ where: { id: variantId } })).productId;
  await page.goto(`${PUBLIC}/tienda/producto/${productId}`);
  await openFold(page, "Entrega y pago");
  await expect(page.getByText(/Gratis desde \$150 según tu zona/)).toBeVisible();
  await page.evaluate((id) => {
    localStorage.setItem("pata-de-perro-carrito", JSON.stringify({ state: { lines: [{ variantId: id, quantity: 1 }] }, version: 0 }));
  }, variantId);
  await page.goto(`${PUBLIC}/tienda/carrito?pedir=1`);
  await page.getByRole("button", { name: /Envío a domicilio/ }).click();
  const zones = page.getByRole("group", { name: "¿En qué zona estás?" });
  // $200 de compra: en Sur (gratis desde $150) no paga; en Norte, sí.
  await zones.getByRole("button", { name: new RegExp(SUR) }).click();
  await expect(page.getByTestId("pedir-avance")).toContainText("$200");
  await page.getByRole("button", { name: /^Cambiar: ¿En qué zona/ }).click();
  await zones.getByRole("button", { name: new RegExp(NORTE) }).click();
  await expect(page.getByTestId("pedir-avance")).toContainText("$250");
  await expect(page.getByText("Te faltan $")).toHaveCount(0);
});

test("la caja cobra el envío de la zona del pedido", async ({ page }) => {
  const order = await db.onlineOrder.findFirstOrThrow({ where: { phone: PHONE } });
  await loginPin(page, PIN.ana);
  await page.goto(`/pos?pedido=${order.id}`);
  await expect(page.getByText(`Pedido ${order.folio} cargado en la cuenta.`)).toBeVisible();
  // El pedido trae su envío: no se ofrece otro.
  await expect(page.locator("#domicilio-envio")).toHaveCount(0);
  await payExactCash(page);
  await expect.poll(async () => (await db.onlineOrder.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("ENTREGADO");
  const closed = await db.onlineOrder.findUniqueOrThrow({
    where: { id: order.id },
    include: { sale: { include: { items: { include: { productVariant: true } } } } },
  });
  const deliveryLine = closed.sale?.items.find((i) => i.productVariant?.productId === "tienda-envio-producto");
  expect(deliveryLine?.productVariant?.name).toBe(NORTE);
  expect(deliveryLine?.lineTotal.toNumber()).toBe(50);
});

test("venta a domicilio en caja: el envío se elige por zona", async ({ page }) => {
  const customer = await db.customer.create({ data: { name: `Domicilio Zonas ${STAMP}`, phone: `36${STAMP}` } });
  await loginPin(page, PIN.ana);
  // El envío no está en la cuadrícula.
  await expect(page.getByRole("button", { name: /Envío a domicilio/ })).toHaveCount(0);
  await page.getByRole("button", { name: "A domicilio" }).click();
  await pickOption(page.locator("#customer"), customer.name, new RegExp(`^${customer.name}`));
  await page.locator("#domicilio-address").fill("Calle Sur 9");
  await addProduct(page, "Latte", ["Chico", "Caliente"]);
  await page.locator("#domicilio-envio").selectOption({ label: `${SUR} · $70.00` });
  await expect(page.getByText(`Envío a domicilio · ${SUR}`)).toBeVisible();
  // Cambiar de zona reemplaza la línea, no la suma.
  await page.locator("#domicilio-envio").selectOption({ label: `${NORTE} · $50.00` });
  await expect(page.getByText(`Envío a domicilio · ${NORTE}`)).toBeVisible();
  await expect(page.getByText(`Envío a domicilio · ${SUR}`)).toHaveCount(0);
  await payExactCash(page);
  await expect.poll(async () => db.sale.count({ where: { customerId: customer.id } })).toBe(1);
  const sale = await db.sale.findFirstOrThrow({
    where: { customerId: customer.id },
    include: { items: { include: { productVariant: true } } },
  });
  const deliveryLines = sale.items.filter((i) => i.productVariant?.productId === "tienda-envio-producto");
  expect(deliveryLines).toHaveLength(1);
  expect(deliveryLines[0].productVariant?.name).toBe(NORTE);
  expect(deliveryLines[0].lineTotal.toNumber()).toBe(50);
});

test("una zona apagada ya no se ofrece ni se acepta", async ({ page, request }) => {
  await loginAdmin(page);
  await page.goto("/configuracion/envios");
  await page.getByRole("button", { name: `Apagar ${SUR}` }).click();
  await expect(page.getByRole("listitem", { name: `Zona ${SUR}` })).toContainText("Apagada");
  const sur = await db.deliveryZone.findFirstOrThrow({ where: { name: SUR }, include: { variant: true } });
  expect(sur.variant.isActive).toBe(false);

  await page.goto(`${PUBLIC}/tienda`);
  await page.evaluate((id) => {
    localStorage.setItem("pata-de-perro-carrito", JSON.stringify({ state: { lines: [{ variantId: id, quantity: 1 }] }, version: 0 }));
  }, variantId);
  await page.goto(`${PUBLIC}/tienda/carrito?pedir=1`);
  await page.getByRole("button", { name: /Envío a domicilio/ }).click();
  await expect(page.getByRole("button", { name: "Continuar" })).toBeVisible();
  await expect(page.getByText(new RegExp(SUR))).toHaveCount(0);

  const res = await request.post(`${PUBLIC}/api/tienda/pedido`, {
    headers: { "cf-connecting-ip": `10.9.${Number(STAMP) % 250}.7` },
    data: {
      items: [{ variantId, quantity: 1 }],
      fulfillment: "ENVIO",
      deliveryZoneId: sur.id,
      name: "Cliente Sur",
      phone: `37${STAMP}`,
      address: "Calle 1",
      privacyAccepted: true,
    },
  });
  expect(await res.json()).toMatchObject({ ok: false, error: "Ya no entregamos en esa zona. Elige otra." });
});

test("Productos no muestra el envío ni su categoría", async ({ page }) => {
  await loginAdmin(page);
  await page.goto("/productos");
  await expect(page.getByRole("heading", { name: "Productos" }).first()).toBeVisible();
  await expect(page.getByText("Envío a domicilio", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "+ Nuevo producto" }).click();
  await page.getByRole("group", { name: "Negocio" }).getByRole("button", { name: "Pet Shop", exact: true }).click();
  await expect(page.getByRole("group", { name: "Categoría", exact: true }).getByRole("button", { name: "Envíos", exact: true })).toHaveCount(0);
});
