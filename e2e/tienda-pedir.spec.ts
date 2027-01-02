import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { PUBLIC_PORT } from "../playwright.config";
import { addFromProduct, db, hashPassword, onlyDeliveryZone, continueOrder } from "./helpers";

// Rediseño, fase 15: pedir en una página y estado del pedido.
const PUBLIC = `http://127.0.0.1:${PUBLIC_PORT}`;
const STAMP = String(Date.now()).slice(-7);
const CATEGORY = `Pedir F15 ${STAMP}`;
const N = { cama: `Cama F15 ${STAMP}`, pelota: `Pelota F15 ${STAMP}`, sueter: `Suéter F15 ${STAMP}` };
const TAGLINE = `Que duerma como rey ${STAMP}.`;
const PHONE = { width: 390, height: 844 };
const ids = {} as Record<keyof typeof N, { product: string; variant: string }>;

let restoreZones: () => Promise<void>;
let before: { onlineStoreEnabled: boolean; storePickupEnabled: boolean; storeDeliveryEnabled: boolean };

test.beforeAll(async () => {
  const branch = await db.branch.findFirstOrThrow();
  before = {
    onlineStoreEnabled: branch.onlineStoreEnabled,
    storePickupEnabled: branch.storePickupEnabled,
    storeDeliveryEnabled: branch.storeDeliveryEnabled,
  };
  restoreZones = await onlyDeliveryZone(`Zona F15 ${STAMP}`, 35, 300);
  await db.branch.updateMany({ data: { onlineStoreEnabled: true, storePickupEnabled: false, storeDeliveryEnabled: true } });
  const category = await db.productCategory.create({ data: { name: CATEGORY, businessUnit: "PET_SHOP" } });
  const stockCategory = await db.ingredientCategory.upsert({ where: { name: "Pet Shop" }, update: {}, create: { name: "Pet Shop" } });
  const rows = [
    ["cama", 200, 5, { featured: true, tagline: TAGLINE, keyPoints: ["Memory foam", "Talla XL", "Bordes altos", "Funda lavable"], onlineDescription: "Suave y firme." }],
    ["pelota", 100, 5, {}],
    ["sueter", 80, 1, { condition: "VERY_GOOD" as const }],
  ] as const;
  for (const [key, price, qty, data] of rows) {
    const product = await db.product.create({
      data: {
        name: N[key],
        categoryId: category.id,
        type: "REVENTA_DIRECTA",
        isPerishable: false,
        branchProducts: { create: { branchId: branch.id } },
        ...data,
        keyPoints: "keyPoints" in data ? [...data.keyPoints] : [],
        variants: { create: { name: "Única", price } },
      },
      include: { variants: true },
    });
    const item = await db.ingredient.create({
      data: { name: `${N[key]} — Única`, categoryId: stockCategory.id, kind: "ATOMICO", baseUnit: "PIEZA", purchaseUnit: "PIEZA" },
    });
    await db.productVariant.update({ where: { id: product.variants[0].id }, data: { stockItemId: item.id } });
    await db.inventoryStock.create({ data: { ingredientId: item.id, stockLocationId: "stock-branch-principal", quantity: qty } });
    ids[key] = { product: product.id, variant: product.variants[0].id };
  }
});

test.afterAll(async () => {
  await db.product.updateMany({ where: { name: { in: Object.values(N) } }, data: { isActive: false } });
  await db.branch.updateMany({ data: before });
  await restoreZones();
});

async function fillCart(page: Page, lines: [keyof typeof N, number][]) {
  await page.goto(`${PUBLIC}/tienda`);
  await page.evaluate(
    (l) => localStorage.setItem("pata-de-perro-carrito", JSON.stringify({ state: { lines: l }, version: 0 })),
    lines.map(([key, quantity]) => ({ variantId: ids[key].variant, quantity }))
  );
}

async function noOverflow(page: Page) {
  const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(extra).toBeLessThanOrEqual(0);
}

const orderButton = (page: Page) => page.getByRole("button", { name: /^Hacer pedido/ });

async function fillForm(page: Page, phone: string) {
  await page.getByLabel("Tu WhatsApp").fill(phone);
  await page.getByLabel("Tu nombre").fill("Mariana Prueba");
  await page.getByLabel("Calle, número y colonia").fill("Calle Ejemplo 123, Centro");
}

// Pedido hecho por la API, para revisar su página.
async function placeOrder(page: Page, phone: string, lines: [keyof typeof N, number][]) {
  const res = await page.request.post(`${PUBLIC}/api/tienda/pedido`, {
    data: {
      items: lines.map(([key, quantity]) => ({ variantId: ids[key].variant, quantity })),
      fulfillment: "ENVIO",
      name: "Mariana Prueba",
      phone,
      address: "Calle Ejemplo 123",
      privacyAccepted: true,
    },
  });
  const data = await res.json();
  expect(data, JSON.stringify(data)).toMatchObject({ ok: true });
  return db.onlineOrder.findFirstOrThrow({ where: { folio: data.folio } });
}

test("de la portada al pedido hecho son 4 pantallas; un doble toque crea uno solo", async ({ page }) => {
  await page.setViewportSize(PHONE);
  const phone = `31${STAMP}1`;
  // 1. Portada · 2. Producto (con su hoja) · 3. Pedir · 4. Pedido hecho.
  await page.goto(`${PUBLIC}/tienda`);
  await page.getByRole("link", { name: N.cama }).first().click();
  await expect(page).toHaveURL(/\/tienda\/producto\//);
  const panel = await addFromProduct(page);
  await panel.getByRole("link", { name: /^Pedir/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "¿Para quién es?" })).toBeVisible();
  // Una sola forma de entrega, una zona y se paga al recibir: nada que elegir,
  // así que son dos pasos.
  await expect(page.getByTestId("pasos-pedido")).toContainText("Paso 1 de 2");
  await expect(page.getByRole("radio")).toHaveCount(0);
  await fillForm(page, phone);
  await page.getByLabel("¿Cómo llegamos? (opcional)").fill("Portón verde");
  await continueOrder(page);
  await expect(page.getByRole("heading", { level: 1, name: "Revisa y confirma" })).toBeFocused();
  await expect(page.getByTestId("pedir-entrega")).toContainText("Calle Ejemplo 123, Centro. Cómo llegar: Portón verde");
  await expect(page.getByTestId("pedir-pago")).toContainText("Pagas al recibir");
  // "Atrás" regresa un paso con lo escrito, y recargar no lo borra.
  await page.goBack();
  await expect(page.getByLabel("Tu nombre")).toHaveValue("Mariana Prueba");
  await page.reload();
  await expect(page.getByLabel("¿Cómo llegamos? (opcional)")).toHaveValue("Portón verde");
  await continueOrder(page);
  await page.getByLabel(/Acepto el/).check();
  await expect(orderButton(page)).toHaveText("Hacer pedido · $235");
  await orderButton(page).evaluate((b: HTMLButtonElement) => {
    b.click();
    b.click();
  });
  await page.waitForURL(/\/tienda\/pedido\/[a-z0-9]+$/);

  await expect(page.getByRole("heading", { level: 1, name: "¡Listo, Mariana!" })).toBeVisible();
  await expect(page.getByTestId("pedido-total")).toHaveText("Al recibir pagas$235");
  await expect(page.getByTestId("pedido-puntos")).toContainText(/Y sumas \d+ puntos?/);
  const orders = await db.onlineOrder.findMany({ where: { phone } });
  expect(orders).toHaveLength(1);
  expect(orders[0].address).toBe("Calle Ejemplo 123, Centro. Cómo llegar: Portón verde");

  // Al volver a abrirlo se ve cómo va, sin celebración.
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Recibimos tu pedido" })).toBeVisible();
  await expect(page.getByTestId("pedido-celebracion")).toHaveCount(0);
  // Sin avisos por WhatsApp encendidos no se prometen.
  await expect(page.getByText("Guarda este enlace para ver tu pedido.")).toBeVisible();
  await expect(page.getByText(/Te avisamos por WhatsApp/)).toHaveCount(0);

  await db.onlineOrder.update({ where: { id: orders[0].id }, data: { status: "LISTO", readyAt: new Date() } });
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Va en camino" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Estado del pedido" })).toHaveText(/Recibido \(hecho\).*En camino \(hecho\).*En tu casa \(pendiente\)/);
});

test("si falta algo marca cada campo, enfoca el primero y no borra lo escrito", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await fillCart(page, [["pelota", 1]]);
  await page.goto(`${PUBLIC}/tienda/carrito?pedir=1`);
  await page.getByLabel("Tu nombre").fill("Mariana");
  await continueOrder(page);
  await expect(page.getByLabel("Tu WhatsApp")).toBeFocused();
  for (const id of ["order-phone", "order-address"]) {
    await expect(page.locator(`#${id}`)).toHaveAttribute("aria-invalid", "true");
    await expect(page.locator(`#${id}-error`)).toBeVisible();
  }
  await expect(page.locator("#order-name")).not.toHaveAttribute("aria-invalid", "true");
  await expect(page.getByLabel("Tu nombre")).toHaveValue("Mariana");
  // Con un enlace al pago no se salta lo que falta.
  await page.goto(`${PUBLIC}/tienda/carrito?pedir=pago`);
  await expect(page.getByRole("heading", { level: 1, name: "¿Para quién es?" })).toBeVisible();
  await expect(page).toHaveURL(/\?pedir=datos$/);
  // En el último paso, el aviso de privacidad.
  await fillForm(page, `31${STAMP}2`);
  await continueOrder(page);
  await expect(page.getByLabel(/Acepto el/)).not.toBeChecked();
  await orderButton(page).click();
  await expect(page.locator("#order-privacy")).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#order-privacy-error")).toBeVisible();
  // El servidor también exige el aviso.
  const res = await page.request.post(`${PUBLIC}/api/tienda/pedido`, {
    data: { items: [{ variantId: ids.pelota.variant, quantity: 1 }], fulfillment: "ENVIO", name: "Mariana", phone: `31${STAMP}2`, address: "Calle 1" },
  });
  expect((await res.json()).error).toMatch(/acepta el aviso de privacidad/);
});

test("un enlace con cupón lo trae aplicado y a la vista", async ({ page }) => {
  const { code } = await db.discountCode.create({ data: { code: `F15${STAMP}`, type: "PORCENTAJE", value: 10 } });
  await fillCart(page, [["pelota", 1]]);
  await page.goto(`${PUBLIC}/tienda/carrito?pedir=1`);
  await fillForm(page, `31${STAMP}8`);
  await continueOrder(page);
  await expect(page.getByLabel("¿Tienes un código?")).toBeHidden();
  await page.goto(`${PUBLIC}/tienda/carrito?pedir=1&cupon=${code.toLowerCase()}`);
  // Desde el primer paso ya se ve el total con su descuento.
  await expect(page.getByTestId("pedir-avance")).toContainText("$125");
  await expect(page).toHaveURL(/\?pedir=1$/);
  await continueOrder(page);
  await expect(page.getByTestId("resumen-descuento")).toContainText("−$10");
  await expect(page.getByTestId("tus-descuentos")).toHaveAttribute("open", "");
  await expect(orderButton(page)).toHaveText("Hacer pedido · $125");
});

test("con sesión, los datos guardados ya vienen escritos", async ({ page }) => {
  const phone = `31${STAMP}3`;
  await db.customer.create({
    data: {
      name: "Mariana Guardada",
      phone,
      address: "Calle Guardada 5, Centro. Cómo llegar: Junto al parque",
      passwordHash: hashPassword("perrito-feliz-1"),
      passwordSetAt: new Date(),
      loyaltyCard: { create: {} },
    },
  });
  expect((await page.request.post(`${PUBLIC}/api/cuenta/entrar`, { data: { phone, password: "perrito-feliz-1" } })).status()).toBe(200);
  await fillCart(page, [["pelota", 1]]);
  await page.goto(`${PUBLIC}/tienda/carrito?pedir=1`);
  await expect(page.getByLabel("Tu WhatsApp")).toHaveValue(phone);
  await expect(page.getByLabel("Tu nombre")).toHaveValue("Mariana Guardada");
  await expect(page.getByLabel("Calle, número y colonia")).toHaveValue("Calle Guardada 5, Centro");
  await expect(page.getByLabel("¿Cómo llegamos? (opcional)")).toHaveValue("Junto al parque");
});

test("cancelado: motivo en su renglón, y volver a pedir avisa lo que ya no está", async ({ page }) => {
  const order = await placeOrder(page, `31${STAMP}4`, [
    ["pelota", 2],
    ["sueter", 1],
  ]);
  await db.onlineOrder.update({
    where: { id: order.id },
    data: { status: "CANCELADO", cancelReason: "Se agotó el producto", closedAt: new Date(), pointsUsed: 11 },
  });
  await db.product.update({ where: { id: ids.sueter.product }, data: { showOnline: false } });
  try {
    await page.goto(`${PUBLIC}/tienda/pedido/${order.publicToken}`);
    await expect(page.getByRole("heading", { level: 1, name: "Pedido cancelado" })).toBeVisible();
    await expect(page.getByText("No se te cobró nada", { exact: true })).toBeVisible();
    await expect(page.getByText("Motivo: Se agotó el producto", { exact: true })).toBeVisible();
    await expect(page.getByText("Tus 11 puntos ya regresaron")).toBeVisible();
    await page.getByRole("button", { name: "Volver a pedir" }).click();
    await expect(page.getByText(`${N.sueter} ya no está disponible.`)).toBeVisible();
    await page.getByRole("link", { name: "Ver mi carrito" }).click();
    const cart = page.getByRole("list", { name: "Productos en tu carrito" });
    await expect(cart.getByRole("listitem")).toHaveCount(1);
    await expect(cart.getByRole("group", { name: `Cantidad de ${N.pelota}` })).toContainText("2");
  } finally {
    await db.product.update({ where: { id: ids.sueter.product }, data: { showOnline: true } });
  }
});

test("accesibilidad: pedir, pedido hecho y cancelado sin faltas", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const check = async (what: string) => {
    await noOverflow(page);
    expect(await page.evaluate(() => document.getAnimations().filter((a) => a instanceof CSSAnimation).length), what).toBe(0);
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`), what).toEqual([]);
  };
  for (const [i, width] of [360, 1180].entries()) {
    await page.setViewportSize({ width, height: 844 });
    await fillCart(page, [["pelota", 1]]);
    await page.goto(`${PUBLIC}/tienda/carrito?pedir=1`);
    await page.getByText("Agregar una nota").click();
    // La segunda vuelta ya trae los datos de esta pestaña.
    for (const label of ["Tu WhatsApp", "Tu nombre", "Calle, número y colonia"]) await page.getByLabel(label).fill("");
    await continueOrder(page);
    await expect(page.getByText("Revisa los 3 campos marcados.")).toBeVisible();
    await check(`datos ${width}`);
    await fillForm(page, `31${STAMP}${5 + i}`);
    await continueOrder(page);
    await page.getByText("Tengo un cupón").click();
    await orderButton(page).click();
    await expect(page.getByText("Revisa el campo marcado.")).toBeVisible();
    await check(`pago ${width}`);
    await page.getByLabel(/Acepto el/).check();
    await orderButton(page).click();
    await expect(page.getByTestId("pedido-celebracion")).toBeVisible();
    await check(`hecho ${width}`);
    const order = await db.onlineOrder.findFirstOrThrow({ where: { phone: `31${STAMP}${5 + i}` } });
    await db.onlineOrder.update({ where: { id: order.id }, data: { status: "CANCELADO", cancelReason: "Prueba", closedAt: new Date() } });
    await page.reload();
    await expect(page.getByRole("button", { name: "Volver a pedir" })).toBeVisible();
    await check(`cancelado ${width}`);
  }
});
