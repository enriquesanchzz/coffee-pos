import { expect, test } from "@playwright/test";
import { db, continueOrder, loginAdmin, loginPin, onlyDeliveryZone, openOrder, pickOption, PIN, png } from "./helpers";
import { PUBLIC_PORT } from "../playwright.config";

// Compra guiada: punto de entrega y horario por zona, y lo que el dueño
// configura de la tienda (productos que se llevan bien, foto de categoría y
// cliente de un cupón).
const PUBLIC = `http://127.0.0.1:${PUBLIC_PORT}`;
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const PHONE = `38${STAMP}`;
const ZONE = `Guzmán ${STAMP}`;
const POINT = `Jardín principal ${STAMP}`;
const CATEGORY = `Guiada ${STAMP}`;
const name = (n: string) => `${n} Guiada ${STAMP}`;
const ids: Record<string, { product: string; variant: string }> = {};
let categoryId = "";
let restoreZones: (() => Promise<void>) | undefined;
let before: object = {};

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const b = await db.branch.findFirstOrThrow();
  before = {
    onlineStoreEnabled: b.onlineStoreEnabled,
    storePickupEnabled: b.storePickupEnabled,
    storeDeliveryEnabled: b.storeDeliveryEnabled,
    storeDeliveryCutoff: b.storeDeliveryCutoff,
  };
  await db.branch.updateMany({ data: { onlineStoreEnabled: true, storePickupEnabled: true, storeDeliveryEnabled: true, storeDeliveryCutoff: null } });
  restoreZones = await onlyDeliveryZone(ZONE, 30);
  categoryId = (await db.productCategory.create({ data: { name: CATEGORY, businessUnit: "PET_SHOP" } })).id;
  const stock = await db.ingredientCategory.upsert({ where: { name: "Pet Shop" }, update: {}, create: { name: "Pet Shop" } });
  for (const key of ["Cama", "Cobija", "Pelota"]) {
    const item = await db.ingredient.create({
      data: { name: `${name(key)} — Única`, categoryId: stock.id, kind: "ATOMICO", baseUnit: "PIEZA", purchaseUnit: "PIEZA" },
    });
    await db.inventoryStock.create({ data: { ingredientId: item.id, stockLocationId: "stock-branch-principal", quantity: 10 } });
    const p = await db.product.create({
      data: {
        name: name(key),
        categoryId,
        type: "REVENTA_DIRECTA",
        isPerishable: false,
        onlineDescription: "## Materiales\n- **Algodón** suave\n- Lavable",
        variants: { create: [{ name: "Única", price: 200, stockItemId: item.id }] },
        branchProducts: { create: { branchId: "branch-principal" } },
      },
      include: { variants: true },
    });
    ids[key] = { product: p.id, variant: p.variants[0].id };
  }
});

test.afterAll(async () => {
  await db.deliveryZone.update({
    where: { id: "zona-envio-principal" },
    data: { deliveryDays: [], deliveryPoints: [], timeSlots: [], homeDelivery: true },
  });
  await restoreZones?.();
  await db.onlineOrder.updateMany({ where: { phone: PHONE, status: "NUEVO" }, data: { status: "CANCELADO", cancelReason: "Prueba" } });
  await db.product.updateMany({ where: { name: { contains: STAMP } }, data: { isActive: false, showOnline: false } });
  await db.branch.updateMany({ data: before });
});

test("Envíos: la zona ofrece domicilio o punto de entrega, con horarios", async ({ page }) => {
  await loginAdmin(page);
  await page.goto("/configuracion/envios");
  await page.getByRole("button", { name: `Editar ${ZONE}` }).click();
  const form = page.getByRole("form", { name: `Editar zona ${ZONE}` });
  await form.getByLabel("Puntos de entrega (opcional)").fill(`${POINT}\n\nTianguis ${STAMP}`);
  await form.getByRole("button", { name: "Agregar horario" }).click();
  await form.getByLabel("Horario 1, desde").fill("10:00");
  await form.getByLabel("Horario 1, hasta").fill("12:00");
  await form.getByRole("button", { name: "Agregar horario" }).click();
  await form.getByLabel("Horario 2, desde").fill("18:00");
  await form.getByLabel("Horario 2, hasta").fill("17:00");
  await form.getByRole("button", { name: "Guardar zona" }).click();
  await expect(form.getByText(/la hora final debe ser después/)).toBeVisible();
  await form.getByLabel("Horario 2, hasta").fill("20:00");
  for (const day of ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"]) {
    await form.getByRole("checkbox", { name: day, exact: true }).check();
  }
  await form.getByRole("button", { name: "Guardar zona" }).click();
  const row = page.getByRole("listitem", { name: `Zona ${ZONE}` });
  await expect(row).toContainText("Reparto: Todos los días · 10:00 a 12:00, 18:00 a 20:00");
  await expect(row).toContainText(`A domicilio o en: ${POINT} · Tianguis ${STAMP}`);
});

test("el cliente elige punto, día y hora, una pregunta a la vez", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${PUBLIC}/tienda`);
  await page.evaluate((id) => {
    localStorage.setItem("pata-de-perro-carrito", JSON.stringify({ state: { lines: [{ variantId: id, quantity: 1 }] }, version: 0 }));
  }, ids.Cama.variant);
  await page.goto(`${PUBLIC}/tienda/carrito?pedir=1`);
  const place = page.getByRole("group", { name: "¿Dónde te lo entregamos?" });
  await expect(page.getByTestId("pasos-pedido")).toContainText("Paso 1 de 3 · Entrega");
  await expect(place).toHaveCount(0);
  await page.getByRole("button", { name: /^Envío A tu casa/ }).click();
  await expect(place.getByRole("button")).toHaveCount(3);
  await place.getByRole("button", { name: new RegExp(POINT) }).click();
  const day = page.getByRole("group", { name: "¿Qué día lo recoges?" });
  await day.getByRole("button", { name: /^Mañana/ }).click();
  await page.getByRole("group", { name: "¿A qué hora?" }).getByRole("button", { name: "De 18:00 a 20:00" }).click();
  await continueOrder(page);

  // En un punto de entrega no se pide domicilio.
  await expect(page.getByLabel("Calle, número y colonia")).toHaveCount(0);
  await page.getByLabel("Tu WhatsApp").fill(PHONE);
  await page.getByLabel("Tu nombre").fill("Rosa Guiada");
  await continueOrder(page);
  const review = page.getByTestId("pedir-entrega");
  await expect(review).toContainText(`Punto de entrega: ${POINT}`);
  await expect(review).toContainText("de 18:00 a 20:00");
  await page.getByLabel(/Acepto el/).check();
  await page.getByRole("button", { name: "Hacer pedido · $230" }).click();
  await page.waitForURL(/\/tienda\/pedido\/[a-z0-9]+$/);
  await expect(page.getByText(POINT).first()).toBeVisible();

  const order = await db.onlineOrder.findFirstOrThrow({ where: { phone: PHONE }, include: { customer: true } });
  expect(order).toMatchObject({ deliveryPoint: POINT, deliveryTime: "18:00-20:00", address: `Punto de entrega: ${POINT}` });
  // El punto no se guarda como el domicilio de la clienta.
  expect(order.customer?.address).toBeNull();

  await loginPin(page, PIN.ana);
  await page.goto("/pedidos");
  await expect((await openOrder(page, order.folio)).getByTestId("pedido-fecha")).toContainText("de 18:00 a 20:00");
  await page.goto(`/pedidos/ruta?fecha=${order.deliveryDate}`);
  await expect(page.getByTestId("ruta-parada").filter({ hasText: order.folio })).toContainText("De 18:00 a 20:00");
});

test("el servidor rechaza un punto o un horario que la zona no tiene", async ({ request }) => {
  const placed = await db.onlineOrder.findFirstOrThrow({ where: { phone: PHONE } });
  const send = async (extra: object) =>
    (
      await request.post(`${PUBLIC}/api/tienda/pedido`, {
        data: {
          items: [{ variantId: ids.Cama.variant, quantity: 1 }],
          fulfillment: "ENVIO",
          name: "Rosa",
          phone: PHONE,
          deliveryDate: placed.deliveryDate,
          deliveryTime: "10:00-12:00",
          privacyAccepted: true,
          ...extra,
        },
      })
    ).json();
  expect(await send({ deliveryPoint: "Otro lugar" })).toMatchObject({ ok: false });
  expect(await send({ deliveryPoint: POINT, deliveryTime: "03:00-04:00" })).toMatchObject({ ok: false });
  expect(await send({ deliveryPoint: POINT, deliveryTime: undefined })).toMatchObject({ ok: false });
  // Sin punto ni domicilio tampoco.
  expect(await send({})).toMatchObject({ ok: false });
});

test("descuentos: una respuesta que no es de la tienda no se confunde con falta de internet", async ({ page }) => {
  await page.goto(`${PUBLIC}/tienda`);
  await page.evaluate((id) => {
    localStorage.setItem("pata-de-perro-carrito", JSON.stringify({ state: { lines: [{ variantId: id, quantity: 1 }] }, version: 0 }));
    sessionStorage.setItem("pata-de-perro-pedido", JSON.stringify({ fulfillment: "RECOGER", name: "Ana", phone: "5512345678" }));
  }, ids.Cama.variant);
  await page.goto(`${PUBLIC}/tienda/carrito?pedir=pago`);
  await page.getByText("Tengo un cupón").click();
  await page.getByLabel("¿Tienes un código?").fill("ALGO10");
  await page.route("**/api/tienda/cupon", (route) => route.fulfill({ status: 404, contentType: "text/html", body: "<h1>404</h1>" }));
  await page.getByRole("button", { name: "Aplicar" }).click();
  await expect(page.getByText(/Por ahora no podemos calcular descuentos en línea/)).toBeVisible();
  await page.unroute("**/api/tienda/cupon");
  await page.route("**/api/tienda/cupon", (route) => route.abort());
  await page.getByLabel("¿Tienes un código?").fill("ALGO10");
  await page.getByRole("button", { name: "Aplicar" }).click();
  await expect(page.getByText(/No hay conexión/)).toBeVisible();
});

test("favoritos: el circulito dice cuántos lleva", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${PUBLIC}/tienda?categoria=${encodeURIComponent(CATEGORY)}`);
  const tab = page.getByRole("link", { name: /^Favoritos/ }).last();
  await expect(tab).toHaveAccessibleName("Favoritos");
  const hearts = page.getByRole("button", { name: /^Guardar .* en favoritos$/ });
  await hearts.nth(0).click();
  await hearts.nth(1).click();
  await expect(tab).toHaveAccessibleName("Favoritos: 2 productos");
  await expect(tab).toContainText("2");
});

test("Productos: elegir lo que se lleva bien y la foto de la categoría", async ({ page }) => {
  await loginAdmin(page);
  await page.goto("/productos");
  await page.getByLabel("Buscar producto").fill(name("Cama"));
  await page.getByText(name("Cama")).first().click();
  await pickOption(page.getByRole("combobox", { name: "Se llevan bien (opcional)" }), name("Pelota"));
  await pickOption(page.getByRole("combobox", { name: "Se llevan bien (opcional)" }), name("Cobija"));
  await page.getByRole("button", { name: `Subir ${name("Cobija")}` }).click();
  await page.getByRole("button", { name: "Guardar tienda en línea" }).click();
  await expect
    .poll(async () => (await db.product.findUniqueOrThrow({ where: { id: ids.Cama.product } })).complementIds)
    .toEqual([ids.Cobija.product, ids.Pelota.product]);

  await page.goto(`${PUBLIC}/tienda/producto/${ids.Cama.product}`);
  await expect(page.getByTestId("los-dos")).toContainText(name("Cobija"));
  // La descripción sale con formato y los cambios ya no se anuncian.
  const description = page.locator("details").filter({ hasText: "Descripción" });
  await expect(description.getByRole("listitem")).toHaveCount(2);
  await expect(description.locator("strong")).toHaveText("Algodón");
  await expect(description).not.toContainText(/[#*]/);
  await expect(page.locator("main")).not.toContainText(/Cambios|para cambiarlo/);
  // Sin elegir nada ni compras juntas no se rellena con lo mismo de siempre.
  await page.goto(`${PUBLIC}/tienda/producto/${ids.Pelota.product}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByTestId("los-dos")).toHaveCount(0);

  await page.goto("/productos");
  await page.getByRole("button", { name: "Más opciones" }).click();
  await page.getByRole("button", { name: "Editar categorías" }).click();
  await page.getByRole("button", { name: `Editar categoría ${CATEGORY}` }).click();
  const dialog = page.getByRole("dialog", { name: "Editar categoría" });
  await dialog.locator("#edit-category-photo").setInputFiles([{ name: "foto.png", mimeType: "image/png", buffer: png(200, 60, 60) }]);
  await expect(dialog.locator('img[src^="/media/"]')).toBeVisible();
  await dialog.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect.poll(async () => (await db.productCategory.findUniqueOrThrow({ where: { id: categoryId } })).imageUrl).toMatch(/^\/media\//);
  const { imageUrl } = await db.productCategory.findUniqueOrThrow({ where: { id: categoryId } });
  await page.goto(`${PUBLIC}/tienda?buscar=1`);
  await expect(page.locator("main").getByRole("link", { name: CATEGORY }).locator(`img[src*="${imageUrl!.replace(".webp", "")}"]`)).toBeVisible();
});

test("Descuentos: un código de cliente específico dice de quién es y solo lo usa esa persona", async ({ page }) => {
  const owner = await db.customer.create({ data: { name: `Dueña Cupón ${STAMP}`, phone: `39${STAMP}` } });
  await page.setViewportSize({ width: 390, height: 844 });
  await loginAdmin(page);
  await page.goto("/descuentos");
  await page.getByRole("button", { name: /Nuevo código/ }).click();
  const dialog = page.getByRole("dialog", { name: "Nuevo código" });
  // La fecha no se sale del diálogo.
  const box = (await dialog.boundingBox())!;
  const date = (await dialog.locator("#discount-expires").boundingBox())!;
  expect(date.x + date.width).toBeLessThanOrEqual(box.x + box.width);
  await dialog.locator("#discount-code").fill(`DUENA${STAMP}`);
  await dialog.getByLabel("Categoría").selectOption("CLIENTE_ESPECIFICO");
  await dialog.getByRole("button", { name: "Crear código" }).click();
  await expect(dialog.getByText("Elige de qué cliente es el código.")).toBeVisible();
  await pickOption(dialog.getByRole("combobox", { name: "Cliente" }), owner.name, new RegExp(owner.name));
  await expect(dialog.getByTestId("cupon-cliente")).toContainText(owner.name);
  await dialog.getByRole("button", { name: "Crear código" }).click();
  await expect(page.getByRole("button").filter({ hasText: `DUENA${STAMP}` })).toContainText(owner.name);
  const code = await db.discountCode.findFirstOrThrow({ where: { code: `DUENA${STAMP}` } });
  expect(code.customerId).toBe(owner.id);
});
