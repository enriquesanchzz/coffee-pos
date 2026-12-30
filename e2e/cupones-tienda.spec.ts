import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { db, expectSaleRegistered, hashPassword, loginAdmin, loginPin, onlyDeliveryZone, payExactCash, PIN } from "./helpers";
import { PUBLIC_PORT } from "../playwright.config";

// Cupones en la tienda en línea (lib/discount-rules.ts, lib/online-store.ts)
// y cupón de bienvenida que se activa con la primera compra
// (lib/welcome-coupon-activation.ts).
const PUBLIC = `http://127.0.0.1:${PUBLIC_PORT}`;
const BRANCH = "branch-principal";
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const PASSWORD = "perrito-feliz-1";
const CAMA = `Cama Cupón ${STAMP}`;
const OFERTA = `Hueso Oferta ${STAMP}`;
const ANA = { name: `Ana Cupón ${STAMP}`, phone: `37${STAMP}` };
const BETO = { name: `Beto Cupón ${STAMP}`, phone: `38${STAMP}` };

let anaId = "";
let camaId = "";
let ofertaId = "";
let restoreZones: () => Promise<void> = async () => {};
let branchBefore: Record<string, unknown> = {};

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const b = await db.branch.findUniqueOrThrow({ where: { id: BRANCH } });
  branchBefore = {
    onlineStoreEnabled: b.onlineStoreEnabled,
    storePickupEnabled: b.storePickupEnabled,
    storeDeliveryEnabled: b.storeDeliveryEnabled,
    storeLaunchAt: b.storeLaunchAt,
    welcomeCouponPercent: b.welcomeCouponPercent,
    welcomeCouponValidDays: b.welcomeCouponValidDays,
  };
  await db.branch.update({
    where: { id: BRANCH },
    data: {
      onlineStoreEnabled: true,
      storePickupEnabled: true,
      storeDeliveryEnabled: true,
      storeLaunchAt: null,
      welcomeCouponPercent: 10,
      welcomeCouponValidDays: 30,
    },
  });
  // Envío de $60, gratis desde $400.
  restoreZones = await onlyDeliveryZone("Centro", 60, 400);

  const category = await db.productCategory.create({ data: { name: `Cupones ${STAMP}`, businessUnit: "PET_SHOP" } });
  const stockCategory = await db.ingredientCategory.upsert({ where: { name: "Pet Shop" }, update: {}, create: { name: "Pet Shop" } });
  const make = async (name: string, price: number, promoPrice?: number) => {
    const item = await db.ingredient.create({
      data: { name: `${name} — Única`, categoryId: stockCategory.id, kind: "ATOMICO", baseUnit: "PIEZA", purchaseUnit: "PIEZA" },
    });
    await db.inventoryStock.create({ data: { ingredientId: item.id, stockLocationId: "stock-branch-principal", quantity: 40 } });
    const product = await db.product.create({
      data: {
        name,
        categoryId: category.id,
        type: "REVENTA_DIRECTA",
        isPerishable: false,
        variants: { create: [{ name: "Única", price, promoPrice, stockItemId: item.id }] },
        branchProducts: { create: { branchId: BRANCH } },
      },
      include: { variants: true },
    });
    return product.variants[0].id;
  };
  camaId = await make(CAMA, 200);
  ofertaId = await make(OFERTA, 100, 80);

  const passwordHash = hashPassword(PASSWORD);
  const customer = (c: typeof ANA) =>
    db.customer.create({ data: { ...c, passwordHash, passwordSetAt: new Date(), loyaltyCard: { create: {} } } });
  anaId = (await customer(ANA)).id;
  await customer(BETO);
});

test.afterAll(async () => {
  await db.product.updateMany({ where: { name: { in: [CAMA, OFERTA] } }, data: { isActive: false } });
  await db.discountCode.updateMany({ where: { code: { endsWith: STAMP } }, data: { isActive: false } });
  await restoreZones();
  await db.branch.update({ where: { id: BRANCH }, data: branchBefore });
});

let couponSeq = 0;
async function coupon(data: Record<string, unknown> = {}) {
  return db.discountCode.create({
    data: { code: `C${couponSeq++}X${STAMP}`, type: "PORCENTAJE", value: 10, customerId: anaId, ...data },
  });
}
const couponNow = (id: string) => db.discountCode.findUniqueOrThrow({ where: { id } });

async function signIn(request: APIRequestContext, who: typeof ANA) {
  const res = await request.post(`${PUBLIC}/api/cuenta/entrar`, { data: { phone: who.phone, password: PASSWORD } });
  expect(res.status(), await res.text()).toBe(200);
}

const orderData = (extra: Record<string, unknown> = {}) => ({
  items: [{ variantId: camaId, quantity: 1 }],
  fulfillment: "RECOGER",
  name: ANA.name,
  phone: ANA.phone,
  privacyAccepted: true,
  ...extra,
});

async function order(request: APIRequestContext, extra: Record<string, unknown> = {}) {
  const res = await request.post(`${PUBLIC}/api/tienda/pedido`, { data: orderData(extra) });
  return { status: res.status(), ...(await res.json()) } as { status: number; ok: boolean; folio: string; error?: string; coupon?: boolean };
}

const quote = async (request: APIRequestContext, code: string, items = [{ variantId: camaId, quantity: 1 }]) =>
  (await (await request.post(`${PUBLIC}/api/tienda/cupon`, { data: { code, items } })).json()) as {
    ok: boolean;
    discount: number;
    subtotal: number;
    error?: string;
  };

const orderOf = (folio: string) =>
  db.onlineOrder.findUniqueOrThrow({ where: { folio }, include: { sale: { include: { payments: true, items: true } } } });

async function openInPos(page: Page, folio: string) {
  await loginPin(page, PIN.ana);
  await page.evaluate(() => localStorage.clear());
  await page.goto("/pedidos");
  await page.getByRole("listitem").filter({ hasText: folio }).first().getByRole("link", { name: "Cobrar en caja" }).click();
  await page.waitForURL(/\/pos$/);
  await expect(page.getByText(`Pedido ${folio}`).first()).toBeVisible();
}

async function annul(page: Page, saleId: string) {
  await loginAdmin(page);
  await page.goto(`/ventas/${saleId}`);
  await page.getByRole("button", { name: "Anular venta" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Motivo").fill("Prueba e2e de cupones");
  await dialog.getByLabel("PIN de quien autoriza").fill(PIN.ana);
  await dialog.getByRole("button", { name: "Anular venta" }).click();
  await expect(dialog).toBeHidden();
}

test("entra desde el carrito, elige su cupón y paga exactamente ese total al recibir", async ({ page }) => {
  const mine = await coupon();
  const cafe = await coupon({ businessUnit: "CAFE" });
  await page.setViewportSize({ width: 390, height: 844 });
  const product = await db.productVariant.findUniqueOrThrow({ where: { id: camaId } });
  await page.goto(`${PUBLIC}/tienda/producto/${product.productId}`);
  await page.getByRole("button", { name: /Agregar/ }).first().click();
  await page.goto(`${PUBLIC}/tienda/carrito`);
  await expect(page.getByTestId("resumen-descuento")).toHaveCount(0);

  // Sin sesión: entrar y volver al mismo carrito.
  await page.getByRole("link", { name: "Entra a tu cuenta para usar tus descuentos" }).click();
  await expect(page.getByRole("heading", { name: "Entra a tu cuenta" })).toBeVisible();
  await page.getByLabel("Teléfono (WhatsApp)").fill(ANA.phone);
  await page.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL(/\/tienda\/carrito$/);
  await expect(page.getByRole("link", { name: CAMA })).toBeVisible();

  // Los de Cafetería no se ofrecen en la tienda.
  const discounts = page.getByTestId("tus-descuentos");
  await expect(discounts.getByRole("radio")).toHaveCount(2);
  await expect(discounts).not.toContainText(cafe.code);
  await discounts.getByRole("radio", { name: /^10%/ }).check();
  await expect(discounts.getByText("Te descontamos $20.00.")).toBeVisible();

  // El descuento no toca el envío.
  await page.getByRole("radio", { name: /Envío a domicilio/ }).check();
  await page.getByLabel("Dirección de entrega").fill("Calle Uno 123");
  await expect(page.getByTestId("resumen-descuento")).toContainText("−$20.00");
  await expect(page.getByText("$240.00")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByRole("button", { name: "Revisar pedido" }).click();
  await expect(page.getByRole("heading", { name: "Confirma tu pedido" })).toBeVisible();
  await expect(page.getByTestId("resumen-descuento")).toContainText("−$20.00");
  await expect(page.getByText("$240.00")).toBeVisible();
  await page.getByLabel(/acepto el/).check();
  await page.getByRole("button", { name: "Hacer pedido" }).click();
  await page.waitForURL(/\/tienda\/pedido\/[a-z0-9]+$/);
  await expect(page.getByTestId("pedido-descuento")).toContainText("−$20.00");
  await expect(page.getByText("$240.00")).toBeVisible();

  const placed = await db.onlineOrder.findFirstOrThrow({ where: { customerId: anaId }, orderBy: { createdAt: "desc" } });
  expect(placed.discountCodeId).toBe(mine.id);
  expect(placed.discountTotal.toNumber()).toBe(20);
  expect((await couponNow(mine.id)).usedAt).not.toBeNull();
  await page.goto(`${PUBLIC}/cuenta`);
  await expect(page.getByRole("listitem").filter({ hasText: placed.folio })).toContainText("$240.00");
  await page.goto(`${PUBLIC}/tienda/carrito`);

  // En caja: ya viene aplicado, no admite otro y se cobra lo mismo, aunque el
  // cupón ya haya vencido y el precio haya bajado.
  await db.discountCode.update({ where: { id: mine.id }, data: { expiresAt: new Date(Date.now() - 86_400_000) } });
  await db.productVariant.update({ where: { id: camaId }, data: { price: 150 } });
  await page.setViewportSize({ width: 1366, height: 900 });
  await openInPos(page, placed.folio);
  await page.getByRole("button", { name: "Cobrar" }).click();
  await expect(page.getByTestId("cupon-del-pedido")).toContainText("−$20.00");
  await expect(page.getByRole("button", { name: /^Cupón o descuento/ })).toBeHidden();
  await page.getByRole("button", { name: "Exacto" }).click();
  await page.getByRole("button", { name: "Cobrar $240.00 en efectivo" }).click();
  await expectSaleRegistered(page);
  await db.productVariant.update({ where: { id: camaId }, data: { price: 200 } });

  const { sale, status } = await orderOf(placed.folio);
  expect(status).toBe("ENTREGADO");
  expect(sale).toMatchObject({ discountCodeId: mine.id });
  expect([sale!.subtotal, sale!.discountTotal, sale!.total].map((n) => n.toNumber())).toEqual([260, 20, 240]);

  // Anular la venta devuelve el cupón, como cualquier otro.
  await annul(page, sale!.id);
  expect((await couponNow(mine.id)).usedAt).toBeNull();
});

test("un cupón personal exige la sesión y el teléfono de su dueño", async ({ playwright }) => {
  const mine = await coupon();
  const guest = await playwright.request.newContext();
  const beto = await playwright.request.newContext();
  const ana = await playwright.request.newContext();
  await signIn(beto, BETO);
  await signIn(ana, ANA);
  const use = { couponCode: mine.code, expectedTotal: 180 };

  // Con su teléfono pero sin su sesión no basta; y el aviso no dice de quién es.
  for (const who of [guest, beto]) {
    expect((await quote(who, mine.code)).error).toMatch(/no existe o ya no se puede usar/);
    const res = await order(who, use);
    expect(res).toMatchObject({ status: 400, coupon: true });
    expect(res.error).toMatch(/no existe o ya no se puede usar/);
  }
  // Su sesión, con el teléfono de otra cuenta.
  expect((await order(ana, { ...use, phone: BETO.phone })).error).toMatch(/solo se puede usar con el teléfono de tu cuenta/);
  // Un total distinto al que vio no pasa.
  expect(await order(ana, { ...use, expectedTotal: 150 })).toMatchObject({ status: 400, coupon: true });
  expect((await couponNow(mine.id)).usedAt).toBeNull();

  expect(await quote(ana, mine.code)).toMatchObject({ ok: true, discount: 20, subtotal: 200 });
  const ok = await order(ana, use);
  expect(ok.ok, ok.error).toBe(true);
  expect((await orderOf(ok.folio)).customerId).toBe(anaId);
  await Promise.all([guest, beto, ana].map((c) => c.dispose()));
});

test("dos pedidos a la vez no usan el mismo cupón, y cancelar lo libera", async ({ page }) => {
  const mine = await coupon();
  await signIn(page.request, ANA);
  const use = { couponCode: mine.code, expectedTotal: 180 };
  const results = await Promise.all([order(page.request, use), order(page.request, use)]);
  expect(results.map((r) => r.ok).sort()).toEqual([false, true]);
  expect(results.find((r) => !r.ok)!.error).toMatch(/ya se usó|cambió/);
  const { folio } = results.find((r) => r.ok)!;

  await loginPin(page, PIN.luis);
  await page.goto("/pedidos");
  const card = page.getByRole("listitem").filter({ hasText: folio }).first();
  await expect(card.getByTestId("pedido-descuento")).toContainText("−$20.00");
  await expect(card).toContainText("$180.00");
  await card.getByRole("button", { name: "Cancelar pedido" }).click();
  await page.getByLabel("Motivo").fill("No pasó");
  await page.getByRole("dialog").getByRole("button", { name: "Cancelar pedido" }).click();
  await expect.poll(async () => (await orderOf(folio)).status).toBe("CANCELADO");
  expect((await couponNow(mine.id)).usedAt).toBeNull();
});

test("si en caja se quita lo que descontaba el cupón, no se gasta", async ({ page }) => {
  const mine = await coupon();
  await signIn(page.request, ANA);
  const items = [
    { variantId: camaId, quantity: 1 },
    { variantId: ofertaId, quantity: 1 },
  ];
  // Solo descuenta la cama; el hueso ya trae precio promocional.
  const { folio, error } = await order(page.request, { items, couponCode: mine.code, expectedTotal: 260 });
  expect(folio, error).toBeTruthy();
  expect((await couponNow(mine.id)).usedAt).not.toBeNull();

  await openInPos(page, folio);
  await page.getByRole("button", { name: `Quitar ${CAMA}` }).click();
  await payExactCash(page);

  const { sale, status } = await orderOf(folio);
  expect(status).toBe("ENTREGADO");
  expect(sale!.discountCodeId).toBeNull();
  expect([sale!.discountTotal, sale!.total].map((n) => n.toNumber())).toEqual([0, 80]);
  expect((await couponNow(mine.id)).usedAt).toBeNull();
});

test("código general sin sesión: no descuenta ofertas ni envío, y el envío gratis se mide antes", async ({ request }) => {
  const general = await coupon({ customerId: null, value: 50 });
  const items = [
    { variantId: camaId, quantity: 2 },
    { variantId: ofertaId, quantity: 1 },
  ];
  // 2 × 200 con 50%; el hueso ya trae precio promocional.
  expect(await quote(request, general.code, items)).toMatchObject({ ok: true, discount: 200, subtotal: 480 });
  expect((await quote(request, general.code, [items[1]])).error).toMatch(/ya traen promoción/);

  // $480 antes del descuento: el envío (gratis desde $400) sigue gratis.
  const res = await order(request, {
    items,
    fulfillment: "ENVIO",
    address: "Calle 2",
    phone: `31${STAMP}`,
    couponCode: general.code.toLowerCase(),
    expectedTotal: 280,
  });
  expect(res.ok, res.error).toBe(true);
  const placed = await orderOf(res.folio);
  expect([placed.subtotal, placed.discountTotal, placed.deliveryFee].map((n) => n.toNumber())).toEqual([480, 200, 0]);
  // Lo puede usar otra persona.
  expect((await quote(request, general.code)).ok).toBe(true);
});

test("si el cupón deja de valer antes de enviar, se avisa y se recalcula el total", async ({ page }) => {
  const mine = await coupon();
  await signIn(page.request, ANA);
  const product = await db.productVariant.findUniqueOrThrow({ where: { id: camaId } });
  await page.goto(`${PUBLIC}/tienda/producto/${product.productId}`);
  await page.getByRole("button", { name: /Agregar/ }).first().click();
  await page.goto(`${PUBLIC}/tienda/carrito`);
  await page.getByRole("radio", { name: /Recoger en tienda/ }).check();
  await page.getByLabel("¿Tienes un código?").fill(mine.code);
  await page.getByRole("button", { name: "Aplicar" }).click();
  await expect(page.getByTestId("resumen-descuento")).toContainText("−$20.00");
  await page.getByRole("button", { name: "Revisar pedido" }).click();
  await page.getByLabel(/acepto el/).check();
  await db.discountCode.update({ where: { id: mine.id }, data: { isActive: false } });
  await page.getByRole("button", { name: "Hacer pedido" }).click();
  await expect(page.getByText("Este código de descuento ya no es válido.", { exact: true })).toBeVisible();
  await expect(page.getByText(/Quitamos el descuento: revisa tu total/)).toBeVisible();
  await expect(page.getByTestId("resumen-descuento")).toHaveCount(0);
  await expect(page.getByText("Total a pagar al recoger").locator("..")).toContainText("$200.00");
  expect(await db.onlineOrder.count({ where: { discountCodeId: mine.id } })).toBe(0);
  // Ya vio el total nuevo: ahora sí se envía, sin descuento.
  await page.getByRole("button", { name: "Hacer pedido" }).click();
  await page.waitForURL(/\/tienda\/pedido\/[a-z0-9]+$/);
  await expect(page.getByTestId("pedido-descuento")).toHaveCount(0);
});

test("bienvenida: no sirve en la primera compra, se activa al cobrarla y sirve en la segunda", async ({ page }) => {
  const phone = `32${STAMP}`;
  const first = await order(page.request, { name: "Nueva Clienta", phone });
  expect(first.ok, first.error).toBe(true);
  const welcome = async () => db.discountCode.findFirstOrThrow({ where: { customer: { phone } } });
  expect(await welcome()).toMatchObject({ isActive: false, awaitsFirstSale: true, expiresAt: null });

  await openInPos(page, first.folio);
  await payExactCash(page);
  const { sale } = await orderOf(first.folio);
  expect(sale!.discountTotal.toNumber()).toBe(0);
  const active = await welcome();
  expect(active).toMatchObject({ isActive: true, awaitsFirstSale: false, activatedBySaleId: sale!.id, usedAt: null });
  // La vigencia (30 días) corre desde esta compra.
  const days = (active.expiresAt!.getTime() - Date.now()) / 86_400_000;
  expect(days).toBeGreaterThan(29.9);
  expect(days).toBeLessThanOrEqual(30);

  // Anular esa compra lo regresa a "por activar"; la siguiente lo activa otra vez.
  await annul(page, sale!.id);
  expect(await welcome()).toMatchObject({ isActive: false, awaitsFirstSale: true, activatedBySaleId: null, expiresAt: null });
  const second = await order(page.request, { name: "Nueva Clienta", phone });
  await openInPos(page, second.folio);
  await payExactCash(page);
  expect((await welcome()).isActive).toBe(true);

  // Segunda compra en línea, con su cuenta.
  await db.customer.update({ where: { phone }, data: { passwordHash: hashPassword(PASSWORD), passwordSetAt: new Date() } });
  await signIn(page.request, { name: "", phone });
  const code = (await welcome()).code;
  const third = await order(page.request, { name: "Nueva Clienta", phone, couponCode: code, expectedTotal: 180 });
  expect(third.ok, third.error).toBe(true);
  expect((await orderOf(third.folio)).discountTotal.toNumber()).toBe(20);
});

test("bienvenida en caja: el alta no ofrece el código y sirve desde la segunda venta", async ({ page }) => {
  const phone = `30${STAMP}`;
  await loginAdmin(page);
  await page.goto("/clientes/nuevo");
  await page.getByLabel("Nombre").fill(`Caja Bienvenida ${STAMP}`);
  await page.getByLabel("Teléfono").fill(phone);
  await page.getByRole("button", { name: "Crear cliente" }).click();
  await expect(page.getByText(/Su cupón de bienvenida de 10% se activa con su primera compra/)).toBeVisible();
  const customer = await db.customer.findUniqueOrThrow({ where: { phone }, include: { discountCodes: true } });
  await expect(page.locator("body")).not.toContainText(customer.discountCodes[0].code);
  expect(customer.discountCodes[0]).toMatchObject({ isActive: false, awaitsFirstSale: true });

  // Primera venta (el pedido en línea cuenta al cobrarse): el cupón no aparece.
  const first = await order(page.request, { name: customer.name, phone });
  await openInPos(page, first.folio);
  await page.getByRole("button", { name: "Cobrar" }).click();
  await expect(page.getByRole("button", { name: "Cupón o descuento", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Exacto" }).click();
  await page.getByRole("button", { name: "Cobrar $200.00 en efectivo" }).click();
  await expectSaleRegistered(page);

  // Segunda, en caja: ya se ofrece y descuenta.
  const second = await order(page.request, { name: customer.name, phone });
  await openInPos(page, second.folio);
  await page.getByRole("button", { name: "Cobrar" }).click();
  await page.getByRole("button", { name: /^Cupón o descuento.*1 cupón disponible/ }).click();
  const adjust = page.locator("#checkout-adjust");
  await adjust.getByRole("button", { name: /^Sí, es/ }).click();
  await adjust.getByRole("button", { name: customer.discountCodes[0].code }).click();
  await page.getByRole("button", { name: "Exacto" }).click();
  await page.getByRole("button", { name: "Cobrar $180.00 en efectivo" }).click();
  await expectSaleRegistered(page);
  expect((await couponNow(customer.discountCodes[0].id)).usedAt).not.toBeNull();
});

test("adivinar códigos se bloquea por conexión", async ({ request }) => {
  const general = await coupon({ customerId: null });
  const ask = (code: string, ip: string) =>
    request
      .post(`${PUBLIC}/api/tienda/cupon`, {
        data: { code, items: [{ variantId: camaId, quantity: 1 }] },
        headers: { "cf-connecting-ip": ip },
      })
      .then((r) => r.json());
  const { pinMaxAttempts } = await db.branch.findUniqueOrThrow({ where: { id: BRANCH } });
  for (let i = 0; i < pinMaxAttempts; i++) expect((await ask(`NO-EXISTE-${i}`, "203.0.113.9")).error).toMatch(/no existe/);
  // Bloqueada: ni un código bueno contesta. Otra conexión sigue igual.
  expect((await ask(general.code, "203.0.113.9")).error).toMatch(/Demasiados intentos/);
  expect(await ask(general.code, "203.0.113.10")).toMatchObject({ ok: true, discount: 20 });
});
