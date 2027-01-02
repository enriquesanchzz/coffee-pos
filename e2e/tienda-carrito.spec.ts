import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { PUBLIC_PORT } from "../playwright.config";
import { addFromProduct, db, onlyDeliveryZone, openFold, chooseDelivery, continueOrder } from "./helpers";

// Rediseño, fase 14: ficha del producto, "Agregado", cajón y carrito.
const PUBLIC = `http://127.0.0.1:${PUBLIC_PORT}`;
const STAMP = String(Date.now()).slice(-7);
const CATEGORY = `Carrito F14 ${STAMP}`;
const N = { cama: `Cama F14 ${STAMP}`, pelota: `Pelota F14 ${STAMP}`, sueter: `Suéter F14 ${STAMP}` };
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
  restoreZones = await onlyDeliveryZone(`Zona F14 ${STAMP}`, 35, 300);
  await db.branch.updateMany({ data: { onlineStoreEnabled: true, storePickupEnabled: true, storeDeliveryEnabled: true } });
  const category = await db.productCategory.create({ data: { name: CATEGORY, businessUnit: "PET_SHOP" } });
  const stockCategory = await db.ingredientCategory.upsert({ where: { name: "Pet Shop" }, update: {}, create: { name: "Pet Shop" } });
  const rows = [
    ["cama", 200, 5, { tagline: TAGLINE, keyPoints: ["Memory foam", "Talla XL", "Bordes altos", "Funda lavable"], onlineDescription: "Suave y firme." }],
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

const goProduct = (page: Page, key: keyof typeof N) => page.goto(`${PUBLIC}/tienda/producto/${ids[key].product}`);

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

test("ficha: frase, nombre como h1, 3 puntos y lo demás plegado", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await goProduct(page, "cama");
  await expect(page.getByText(TAGLINE)).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(N.cama);
  await expect(page.getByRole("list", { name: "Lo más importante" }).getByRole("listitem")).toHaveCount(3);
  await expect(page.getByRole("button", { name: "Lo quiero · $200" })).toBeInViewport();
  await expect(page.getByText("Funda lavable")).toBeHidden();
  await expect(page.getByText("Suave y firme.")).toBeVisible();
  await openFold(page, "Más detalles");
  // El cuarto punto no se pierde.
  await expect(page.getByText("Funda lavable")).toBeVisible();
  await openFold(page, "Entrega y pago");
  await expect(page.getByText("Envío $35 · Gratis desde $300")).toBeVisible();
  await noOverflow(page);
});

test("celular: 'Lo quiero' abre Agregado con envío, sugerencia y total", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await goProduct(page, "cama");
  const buy = page.getByRole("button", { name: /^Lo quiero/ });
  const sheet = await addFromProduct(page);
  await expect(sheet).toHaveAccessibleName("Agregado a tu carrito");
  await expect(sheet.getByTestId("barra-envio")).toContainText("Envío $35. Con $100 más, es gratis");
  await expect(sheet.getByRole("link", { name: "Pedir · $235" })).toBeVisible();
  // El foco no sale de la hoja y regresa al botón al cerrar.
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => document.activeElement === document.body || !!document.activeElement?.closest("dialog"))).toBe(true);
  }
  await sheet.getByRole("button", { name: "Seguir viendo" }).click();
  await expect(sheet).toHaveCount(0);
  await expect(buy).toBeFocused();
});

test("pieza única: no se agrega dos veces", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await goProduct(page, "sueter");
  await page.getByRole("button", { name: /^Lo quiero/ }).evaluate((b: HTMLElement) => {
    b.click();
    b.click();
  });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: /^Lo quiero/ })).toHaveCount(0);
  await page.getByRole("link", { name: "Ya está en tu carrito" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Tu carrito" })).toBeVisible();
  await expect(page.getByText("Pieza única")).toBeVisible();
  await expect(page.getByRole("button", { name: /Agregar uno de/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: `Quitar ${N.sueter}` })).toBeVisible();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("pata-de-perro-carrito")!).state);
  expect(saved).toEqual({ lines: [{ variantId: ids.sueter.variant, quantity: 1 }] });
});

test("computadora: la píldora abre el cajón, − quita y Deshacer lo regresa", async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await fillCart(page, [
    ["cama", 1],
    ["pelota", 2],
  ]);
  await goProduct(page, "cama");
  const pill = page.getByTestId("pildora-carrito");
  await expect(pill).toHaveAccessibleName("Carrito: 3 piezas, $400");
  await pill.click();
  const cart = page.getByRole("dialog", { name: "Tu carrito" });
  await expect(cart.getByTestId("barra-envio")).toContainText("¡Envío gratis!");
  await expect(cart.getByTestId("carrito-total")).toHaveText("Total con envío$400");
  await cart.getByRole("button", { name: `Quitar uno de ${N.pelota}` }).click();
  await expect(cart.getByTestId("carrito-total")).toHaveText("Total con envío$300");
  await cart.getByRole("button", { name: `Quitar ${N.pelota}` }).click();
  await expect(cart.getByTestId("carrito-total")).toHaveText("Total con envío$235");
  const undo = cart.getByRole("button", { name: "Deshacer" });
  await expect(undo).toBeFocused();
  await undo.click();
  await expect(cart.getByRole("listitem").nth(1)).toContainText(N.pelota);
  await expect(cart.getByRole("listitem").nth(1)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(cart).toHaveCount(0);
  await expect(pill).toBeFocused();
});

test("el total del carrito es el que cobra el servidor", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await fillCart(page, [
    ["cama", 1],
    ["sueter", 1],
  ]);
  await page.goto(`${PUBLIC}/tienda/carrito`);
  await expect(page.getByTestId("carrito-total")).toHaveText("Total con envío$315");
  await page.getByRole("button", { name: "Pedir" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "¿Cómo lo quieres recibir?" })).toBeFocused();
  await chooseDelivery(page, /Envío a domicilio/);
  await page.getByLabel("Tu nombre").fill(`Cliente F14 ${STAMP}`);
  // "Atrás" regresa paso por paso hasta el carrito y no se pierde lo escrito.
  await page.goBack();
  await expect(page.getByTestId("order-fulfillment-elegido")).toContainText("Envío a domicilio");
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1, name: "Tu carrito" })).toBeVisible();
  await page.getByRole("button", { name: "Pedir" }).click();
  await continueOrder(page);
  await expect(page.getByLabel("Tu nombre")).toHaveValue(`Cliente F14 ${STAMP}`);
  await page.getByLabel("Tu WhatsApp").fill(`38${STAMP}0`);
  await page.getByLabel("Calle, número y colonia").fill("Calle 14");
  await continueOrder(page);
  await page.getByLabel(/Acepto el/).check();
  await page.getByRole("button", { name: "Hacer pedido" }).click();
  await page.waitForURL(/\/tienda\/pedido\/[a-z0-9]+$/);
  const order = await db.onlineOrder.findFirstOrThrow({ where: { phone: `38${STAMP}0` } });
  expect(order.subtotal.toNumber() + order.deliveryFee.toNumber()).toBe(315);
});

test("carrito vacío: deshacer sigue a la mano y lleva a la tienda", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await fillCart(page, [["pelota", 1]]);
  await page.goto(`${PUBLIC}/tienda/carrito`);
  await page.getByRole("button", { name: `Quitar ${N.pelota}` }).click();
  await expect(page.getByRole("heading", { name: "Tu carrito tiene hambre" })).toBeVisible();
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(page.getByRole("list", { name: "Productos en tu carrito" })).toContainText(N.pelota);
  await page.getByRole("button", { name: `Quitar ${N.pelota}` }).click();
  await page.getByRole("link", { name: "Ver la tienda" }).click();
  await expect(page).toHaveURL(/\/tienda$/);
});

test("accesibilidad: ficha, Agregado, cajón, carrito y vacío sin faltas", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const check = async (what: string) => {
    await noOverflow(page);
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`), what).toEqual([]);
  };
  for (const width of [390, 1180]) {
    await page.setViewportSize({ width, height: 844 });
    await fillCart(page, []);
    await page.goto(`${PUBLIC}/tienda/carrito`);
    await expect(page.getByRole("heading", { name: "Tu carrito tiene hambre" })).toBeVisible();
    await check(`vacío ${width}`);
    await goProduct(page, "cama");
    for (const fold of ["Más detalles", "Entrega y pago"]) await openFold(page, fold);
    await check(`ficha ${width}`);
    const panel = await addFromProduct(page);
    await expect(panel.getByTestId("barra-envio")).toBeVisible();
    // Con "reducir movimiento" nada se anima.
    expect(await page.evaluate(() => document.getAnimations().filter((a) => a instanceof CSSAnimation).length)).toBe(0);
    await check(`agregado ${width}`);
    await page.goto(`${PUBLIC}/tienda/carrito`);
    await expect(page.getByTestId("carrito-total")).toBeVisible();
    await check(`carrito ${width}`);
    await page.goto(`${PUBLIC}/tienda/carrito?pedir=1`);
    await expect(page.getByRole("heading", { name: "¿Cómo lo quieres recibir?" })).toBeVisible();
    await check(`pedir ${width}`);
  }
});
