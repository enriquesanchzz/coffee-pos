import AxeBuilder from "@axe-core/playwright";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { db, expectSaleRegistered, hashPassword, loginAdmin, loginPin, PIN, addFromProduct, openOrder, chooseDelivery, continueOrder } from "./helpers";
import { PUBLIC_PORT } from "../playwright.config";

// Puntos del saldo en la tienda en línea (lib/online-order-points.ts): los
// mismos topes que en caja, se apartan al pedir, regresan si se cancela y se
// cobran en firme en caja.
const PUBLIC = `http://127.0.0.1:${PUBLIC_PORT}`;
const BRANCH = "branch-principal";
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const PASSWORD = "perrito-feliz-1";
const CAMA = `Cama Puntos ${STAMP}`;
const COLLAR = `Collar Puntos ${STAMP}`;
const OFERTA = `Hueso Puntos ${STAMP}`;
const ANA = { name: `Ana Puntos ${STAMP}`, phone: `35${STAMP}` };
const BETO = { name: `Beto Puntos ${STAMP}`, phone: `36${STAMP}` };

let anaId = "";
let camaId = "";
let collarId = "";
let ofertaId = "";
let branchBefore: Record<string, unknown> = {};

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const b = await db.branch.findUniqueOrThrow({ where: { id: BRANCH } });
  branchBefore = {
    onlineStoreEnabled: b.onlineStoreEnabled,
    storePickupEnabled: b.storePickupEnabled,
    storeLaunchAt: b.storeLaunchAt,
    loyaltyPointValue: b.loyaltyPointValue,
    loyaltyRedeemEnabledPetShop: b.loyaltyRedeemEnabledPetShop,
    loyaltyRedeemMinPetShop: b.loyaltyRedeemMinPetShop,
    loyaltyRedeemPercentPetShop: b.loyaltyRedeemPercentPetShop,
    loyaltyRedeemMaxPetShop: b.loyaltyRedeemMaxPetShop,
  };
  await db.branch.update({
    where: { id: BRANCH },
    data: {
      onlineStoreEnabled: true,
      storePickupEnabled: true,
      storeLaunchAt: null,
      loyaltyPointValue: 1,
      loyaltyRedeemEnabledPetShop: true,
      loyaltyRedeemMinPetShop: 200,
      loyaltyRedeemPercentPetShop: 5,
      loyaltyRedeemMaxPetShop: 100,
    },
  });

  const category = await db.productCategory.create({ data: { name: `Puntos tienda ${STAMP}`, businessUnit: "PET_SHOP" } });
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
  collarId = await make(COLLAR, 200);
  ofertaId = await make(OFERTA, 300, 250);

  const passwordHash = hashPassword(PASSWORD);
  const customer = (c: typeof ANA) =>
    db.customer.create({ data: { ...c, passwordHash, passwordSetAt: new Date(), loyaltyCard: { create: {} } } });
  anaId = (await customer(ANA)).id;
  await customer(BETO);
});

test.afterAll(async () => {
  await db.product.updateMany({ where: { name: { in: [CAMA, COLLAR, OFERTA] } }, data: { isActive: false } });
  await db.discountCode.updateMany({ where: { code: { endsWith: STAMP } }, data: { isActive: false } });
  await db.branch.update({ where: { id: BRANCH }, data: branchBefore });
});

// Con su movimiento, como un saldo real (así también cuenta su vigencia).
async function setBalance(points: number) {
  const now = await db.loyaltyBalance.findUnique({ where: { customerId_program: { customerId: anaId, program: "PET_SHOP" } } });
  const delta = points - (now?.available ?? 0);
  if (delta !== 0) {
    await db.loyaltyWalletEntry.create({
      data: { customerId: anaId, program: "PET_SHOP", points: delta, reason: delta > 0 ? "RECALCULO" : "AJUSTE", note: "e2e" },
    });
  }
  await db.loyaltyBalance.upsert({
    where: { customerId_program: { customerId: anaId, program: "PET_SHOP" } },
    create: { customerId: anaId, program: "PET_SHOP", available: points },
    update: { available: points },
  });
}
const balance = async () =>
  (await db.loyaltyBalance.findUniqueOrThrow({ where: { customerId_program: { customerId: anaId, program: "PET_SHOP" } } })).available;

async function signIn(request: APIRequestContext, who: typeof ANA) {
  const res = await request.post(`${PUBLIC}/api/cuenta/entrar`, { data: { phone: who.phone, password: PASSWORD } });
  expect(res.status(), await res.text()).toBe(200);
}

const two = () => [
  { variantId: camaId, quantity: 1 },
  { variantId: collarId, quantity: 1 },
];

async function order(request: APIRequestContext, extra: Record<string, unknown> = {}) {
  const res = await request.post(`${PUBLIC}/api/tienda/pedido`, {
    data: { items: two(), fulfillment: "RECOGER", name: ANA.name, phone: ANA.phone, privacyAccepted: true, ...extra },
  });
  return { status: res.status(), ...(await res.json()) } as { status: number; ok: boolean; folio: string; error?: string; coupon?: boolean };
}

const quotePoints = async (request: APIRequestContext, items = two()) =>
  (await (await request.post(`${PUBLIC}/api/tienda/cupon`, { data: { points: true, items } })).json()) as {
    ok: boolean;
    discount: number;
    points: number;
    error?: string;
  };

const strip = (page: Page) => page.getByTestId("franja-puntos");
const pesos = (text: string) => Number(text.replace(/[^\d.]/g, ""));

async function fillCart(page: Page, lines: { variantId: string; quantity: number }[]) {
  await page.goto(`${PUBLIC}/tienda`);
  await page.evaluate(
    (l) => localStorage.setItem("pata-de-perro-carrito", JSON.stringify({ state: { lines: l }, version: 0 })),
    lines
  );
  await page.goto(`${PUBLIC}/tienda/carrito`);
}

const orderOf = (folio: string) =>
  db.onlineOrder.findUniqueOrThrow({ where: { folio }, include: { sale: true } });
const heldFor = (folio: string) => db.loyaltyWalletEntry.findMany({ where: { note: `Pedido ${folio}` }, orderBy: { createdAt: "asc" } });

async function openInPos(page: Page, folio: string) {
  await loginPin(page, PIN.ana);
  await page.evaluate(() => localStorage.clear());
  await page.goto("/pedidos");
  await (await openOrder(page, folio)).getByRole("link", { name: "Cobrar y entregar" }).click();
  await page.waitForURL(/\/pos$/);
  await expect(page.getByText(`Pedido ${folio}`).first()).toBeVisible();
}

test("elige usar sus puntos en el carrito, se apartan y en caja se cobran; anular los regresa", async ({ page }) => {
  await setBalance(300);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page.request, ANA);
  for (const id of [camaId, collarId]) {
    const product = await db.productVariant.findUniqueOrThrow({ where: { id } });
    await page.goto(`${PUBLIC}/tienda/producto/${product.productId}`);
    await addFromProduct(page);
  }
  // $400: 5% = $20, dentro del tope de $100. Empieza apagada.
  await page.goto(`${PUBLIC}/tienda/carrito`);
  await expect(strip(page)).toHaveAttribute("aria-checked", "false");
  await expect(strip(page)).toHaveText("Usa tus puntos Tienes 300 $20");
  await expect(page.getByTestId("carrito-descuento")).toHaveCount(0);
  const before = pesos(await page.getByTestId("carrito-total").locator("b").innerText());
  await strip(page).click();
  await expect(strip(page)).toHaveAttribute("aria-checked", "true");
  await expect(strip(page)).toHaveText("Usas 20 puntos Te quedan 280 −$20");
  await expect(page.getByTestId("carrito-descuento")).toHaveText("Tus puntos−$20");
  expect(pesos(await page.getByTestId("carrito-total").locator("b").innerText())).toBe(before - 20);
  // Lo elegido sigue en "Pedir".
  await page.getByRole("button", { name: "Pedir", exact: true }).click();
  await chooseDelivery(page, /Recoger en tienda/);
  await continueOrder(page);
  await expect(strip(page)).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("resumen-descuento")).toHaveText("Tus puntos−$20");
  await expect(page.getByTestId("pedir-total")).toContainText("$380");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByLabel(/Acepto el/).check();
  await page.getByRole("button", { name: "Hacer pedido" }).click();
  await page.waitForURL(/\/tienda\/pedido\/[a-z0-9]+$/);
  await expect(page.getByTestId("pedido-descuento")).toContainText("−$20");
  await expect(page.getByTestId("pedido-total")).toContainText("$380");
  const promised = (await page.getByTestId("pedido-puntos").locator("strong").innerText()).trim();

  const placed = await db.onlineOrder.findFirstOrThrow({ where: { customerId: anaId }, orderBy: { createdAt: "desc" } });
  expect([placed.pointsUsed, placed.pointsDiscount.toNumber(), placed.discountTotal.toNumber()]).toEqual([20, 20, 0]);
  expect(await balance()).toBe(280);
  expect((await heldFor(placed.folio)).map((e) => [e.reason, e.points, e.saleId])).toEqual([["CANJE", -20, null]]);

  // En caja ya viene aplicado y no admite otro descuento.
  await page.setViewportSize({ width: 1366, height: 900 });
  await openInPos(page, placed.folio);
  await page.getByRole("button", { name: "Cobrar" }).click();
  await expect(page.getByTestId("cupon-del-pedido")).toContainText("Pagado con 20 puntos");
  await expect(page.getByTestId("cupon-del-pedido")).toContainText("−$20.00");
  await expect(page.getByRole("button", { name: /^Cupón o descuento/ })).toBeHidden();
  await page.getByRole("button", { name: "Exacto" }).click();
  await page.getByRole("button", { name: "Cobrar $380.00 en efectivo" }).click();
  await expectSaleRegistered(page);

  const { sale, status } = await orderOf(placed.folio);
  expect(status).toBe("ENTREGADO");
  expect([sale!.discountTotal, sale!.pointsDiscount, sale!.total].map((n) => n.toNumber())).toEqual([20, 20, 380]);
  expect(sale!.pointsRedeemed).toBe(20);
  // Los puntos que prometió la página son los que sumó al cobrarse.
  await page.goto(`${PUBLIC}/tienda/pedido/${placed.publicToken}`);
  await expect(page.getByTestId("pedido-puntos")).toHaveText(`Sumaste ${promised}`);
  const canje = await db.loyaltyWalletEntry.findMany({ where: { saleId: sale!.id, reason: "CANJE" } });
  expect(canje.map((e) => e.points)).toEqual([-20]);
  // Lo apartado ya no queda suelto: todo es de la venta.
  expect((await heldFor(placed.folio)).every((e) => e.saleId === sale!.id)).toBe(true);
  expect(await balance()).toBeGreaterThan(280); // + lo ganado en la compra

  // Anular la venta regresa los puntos usados y quita los ganados.
  await loginAdmin(page);
  await page.goto(`/ventas/${sale!.id}`);
  await page.getByRole("button", { name: "Anular venta" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Motivo").fill("Prueba e2e de puntos");
  await dialog.getByLabel("PIN de quien autoriza").fill(PIN.ana);
  await dialog.getByRole("button", { name: "Anular venta" }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(balance).toBe(300);
});

test("la franja: sin sesión, compra chica, sin saldo o apagado, y puntos o cupón", async ({ page }) => {
  // Conexión propia: los códigos fallidos de otras pruebas no la bloquean.
  await page.setExtraHTTPHeaders({ "cf-connecting-ip": `10.73.${STAMP.slice(-2)}.1` });
  await setBalance(300);
  await page.setViewportSize({ width: 390, height: 844 });
  await fillCart(page, [{ variantId: camaId, quantity: 2 }]);
  // Sin sesión no se ve ningún saldo; al entrar regresa al mismo carrito.
  await expect(strip(page)).toHaveText("Entra y usa tus puntos");
  await strip(page).click();
  await page.getByLabel("Tu WhatsApp").fill(ANA.phone);
  await page.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await page.waitForURL(/\/tienda\/carrito$/);
  await expect(page.getByText(CAMA)).toBeVisible();
  await expect(strip(page)).toContainText("Tienes 300");
  const axe = await new AxeBuilder({ page }).include('[data-testid="franja-puntos"]').analyze();
  expect(axe.violations).toEqual([]);

  // Menos piezas que la compra mínima, con los puntos encendidos: se apagan.
  await strip(page).click();
  await db.branch.update({ where: { id: BRANCH }, data: { loyaltyRedeemMinPetShop: 300 } });
  await page.getByRole("button", { name: /^Quitar uno/ }).click();
  await expect(strip(page)).toHaveText("Usa tus puntos desde $300");
  await expect(page.getByTestId("carrito-descuento")).toHaveCount(0);
  await page.getByRole("button", { name: /^Agregar uno/ }).click();
  await expect(strip(page)).toHaveAttribute("aria-checked", "false");
  await db.branch.update({ where: { id: BRANCH }, data: { loyaltyRedeemMinPetShop: 200 } });

  // Un cupón que no sirve no apaga los puntos; uno que sí, los reemplaza.
  await db.discountCode.create({ data: { code: `VALE${STAMP}`, type: "MONTO_FIJO", value: 30, isReusable: true } });
  await strip(page).click();
  await page.getByRole("button", { name: "Pedir", exact: true }).click();
  await chooseDelivery(page, /Recoger en tienda/);
  await continueOrder(page);
  await page.getByText("Tengo un cupón").click();
  await page.getByLabel("¿Tienes un código?").fill("NOEXISTE99");
  await page.getByRole("button", { name: "Aplicar" }).click();
  await expect(page.getByText(/Ese código no existe/)).toBeVisible();
  await expect(strip(page)).toHaveAttribute("aria-checked", "true");
  await page.getByLabel("¿Tienes un código?").fill(`VALE${STAMP}`);
  await page.getByRole("button", { name: "Aplicar" }).click();
  await expect(page.getByText("El cupón reemplaza a tus puntos")).toBeVisible();
  await expect(strip(page)).toHaveAttribute("aria-checked", "false");
  await expect(page.getByTestId("resumen-descuento")).toContainText("−$30");
  await strip(page).click();
  await expect(page.getByText("El cupón reemplaza a tus puntos")).toHaveCount(0);
  await expect(page.getByTestId("resumen-descuento")).toHaveText("Tus puntos−$20");

  // Canje apagado o sin saldo: no hay franja.
  await db.branch.update({ where: { id: BRANCH }, data: { loyaltyRedeemEnabledPetShop: false } });
  await page.goto(`${PUBLIC}/tienda/carrito`);
  await expect(page.getByText(CAMA)).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect(strip(page)).toHaveCount(0);
  await db.branch.update({ where: { id: BRANCH }, data: { loyaltyRedeemEnabledPetShop: true } });
  await setBalance(0);
  await page.reload();
  await expect(page.getByText(CAMA)).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect(strip(page)).toHaveCount(0);
});

test("computadora: se encienden en el cajón y siguen en Pedir", async ({ page }) => {
  await setBalance(300);
  await signIn(page.request, ANA);
  await page.setViewportSize({ width: 1180, height: 820 });
  await fillCart(page, two());
  await page.goto(`${PUBLIC}/tienda`);
  await page.getByRole("navigation", { name: "Tienda" }).getByTestId("pildora-carrito").click();
  const drawer = page.getByRole("dialog", { name: "Tu carrito" });
  await drawer.getByRole("switch").click();
  await expect(drawer.getByTestId("carrito-descuento")).toHaveText("Tus puntos−$20");
  await drawer.getByRole("link", { name: "Pedir" }).click();
  await chooseDelivery(page, /Recoger en tienda/);
  await continueOrder(page);
  await expect(page.getByTestId("resumen-descuento")).toHaveText("Tus puntos−$20");
});

test("lo que aceptó no cambia: con los puntos ya apagados en Configuración, en caja se cobra igual", async ({ page }) => {
  await setBalance(300);
  await signIn(page.request, ANA);
  // El navegador no decide cuánto ni de quién: solo cuenta la sesión.
  const { folio, error } = await order(page.request, { usePoints: true, expectedTotal: 380, pointsUsed: 300, pointsDiscount: 300, customerId: "otro" });
  expect(folio, error).toBeTruthy();
  expect(await orderOf(folio)).toMatchObject({ customerId: anaId, pointsUsed: 20 });
  await db.branch.update({ where: { id: BRANCH }, data: { loyaltyRedeemEnabledPetShop: false, loyaltyRedeemPercentPetShop: 1 } });
  await openInPos(page, folio);
  await page.getByRole("button", { name: "Cobrar" }).click();
  await expect(page.getByTestId("cupon-del-pedido")).toContainText("Pagado con 20 puntos");
  await page.getByRole("button", { name: "Exacto" }).click();
  await page.getByRole("button", { name: "Cobrar $380.00 en efectivo" }).click();
  await expectSaleRegistered(page);
  await db.branch.update({ where: { id: BRANCH }, data: { loyaltyRedeemEnabledPetShop: true, loyaltyRedeemPercentPetShop: 5 } });
  expect((await orderOf(folio)).sale!.pointsRedeemed).toBe(20);
  await loginAdmin(page);
  await page.goto(`/clientes/${anaId}`);
  // Su historial de puntos va plegado.
  await expect(page.getByText(`Usados en el pedido ${folio}`)).toHaveCount(1);
});

test("las reglas: sesión, sin cupón, su teléfono, compra mínima y total que vio", async ({ playwright }) => {
  await setBalance(300);
  const guest = await playwright.request.newContext();
  const ana = await playwright.request.newContext();
  await signIn(ana, ANA);
  const use = { usePoints: true, expectedTotal: 380 };

  expect((await quotePoints(guest)).error).toMatch(/Entra a tu cuenta/);
  expect((await order(guest, use)).error).toMatch(/Entra a tu cuenta/);
  expect((await order(ana, { ...use, couponCode: `X${STAMP}` })).error).toMatch(/no se combinan con cupones/);
  expect((await order(ana, { ...use, phone: BETO.phone })).error).toMatch(/teléfono de tu cuenta/);
  expect(await order(ana, { ...use, expectedTotal: 400 })).toMatchObject({ status: 400, coupon: true });
  // Menos de la compra mínima ($200), y una oferta no cuenta para la base.
  expect((await quotePoints(ana, [{ variantId: ofertaId, quantity: 1 }])).error).toMatch(/no tiene productos|desde \$200/);
  await db.branch.update({ where: { id: BRANCH }, data: { loyaltyRedeemMinPetShop: 300 } });
  expect((await quotePoints(ana, [{ variantId: camaId, quantity: 1 }])).error).toMatch(/desde \$300/);
  await db.branch.update({ where: { id: BRANCH }, data: { loyaltyRedeemMinPetShop: 200 } });
  expect(await balance()).toBe(300);

  // Tope en pesos: 10 camas = $2,000 → 5% = $100, el tope.
  expect(await quotePoints(ana, [{ variantId: camaId, quantity: 10 }])).toMatchObject({ ok: true, points: 100, discount: 100 });
  expect(await quotePoints(ana)).toMatchObject({ ok: true, points: 20, discount: 20 });
  const ok = await order(ana, use);
  expect(ok.ok, ok.error).toBe(true);
  expect(await balance()).toBe(280);
  await Promise.all([guest, ana].map((c) => c.dispose()));
});

test("ver la franja no gasta las consultas de cupones de la misma conexión", async ({ playwright }) => {
  const { code } = await db.discountCode.create({ data: { code: `RED${STAMP}`, type: "MONTO_FIJO", value: 15, isReusable: true } });
  const guest = await playwright.request.newContext({ extraHTTPHeaders: { "cf-connecting-ip": `10.73.${STAMP.slice(-2)}.2` } });
  // Más que el límite de cupones (120 cada 10 minutos).
  for (let i = 0; i < 13; i++) await Promise.all(Array.from({ length: 10 }, () => quotePoints(guest)));
  const res = await guest.post(`${PUBLIC}/api/tienda/cupon`, { data: { code, items: two() } });
  expect(await res.json()).toMatchObject({ ok: true, discount: 15 });
  await guest.dispose();
});

test("dos pedidos a la vez no gastan el mismo saldo, y cancelar los regresa una vez", async ({ page }) => {
  await setBalance(20);
  await signIn(page.request, ANA);
  const use = { usePoints: true, expectedTotal: 380 };
  const results = await Promise.all([order(page.request, use), order(page.request, use)]);
  expect(results.map((r) => r.ok).sort()).toEqual([false, true]);
  expect(results.find((r) => !r.ok)!.error).toMatch(/No tiene puntos|cambió/);
  expect(await balance()).toBe(0);
  const { folio } = results.find((r) => r.ok)!;

  await loginPin(page, PIN.luis);
  await page.goto("/pedidos");
  const card = await openOrder(page, folio);
  await expect(card.getByTestId("pedido-descuento")).toContainText("−$20.00");
  await card.getByRole("button", { name: "Cancelar pedido" }).click();
  await page.getByLabel("Motivo").fill("No pasó");
  await page.getByRole("dialog").getByRole("button", { name: "Cancelar pedido" }).click();
  await expect.poll(async () => (await orderOf(folio)).status).toBe("CANCELADO");
  expect(await balance()).toBe(20);
  expect((await heldFor(folio)).map((e) => [e.reason, e.points])).toEqual([
    ["CANJE", -20],
    ["CANCELACION", 20],
  ]);
});

test("si en caja se quita una pieza, se usan menos puntos y el resto regresa", async ({ page }) => {
  await setBalance(300);
  await signIn(page.request, ANA);
  const { folio, error } = await order(page.request, { usePoints: true, expectedTotal: 380 });
  expect(folio, error).toBeTruthy();
  expect(await balance()).toBe(280);

  await openInPos(page, folio);
  await page.getByRole("button", { name: `Quitar ${COLLAR}` }).click();
  await page.getByRole("button", { name: "Cobrar" }).click();
  // $200: 5% = $10.
  await expect(page.getByTestId("cupon-del-pedido")).toContainText("Pagado con 10 puntos");
  await page.getByRole("button", { name: "Exacto" }).click();
  await page.getByRole("button", { name: "Cobrar $190.00 en efectivo" }).click();
  await expectSaleRegistered(page);

  const { sale } = await orderOf(folio);
  expect([sale!.pointsRedeemed, sale!.total.toNumber()]).toEqual([10, 190]);
  expect((await db.loyaltyWalletEntry.findMany({ where: { saleId: sale!.id, reason: "CANJE" } })).map((e) => e.points)).toEqual([-10]);
  // 280 + 10 que sobraron + lo ganado.
  expect(await balance()).toBeGreaterThanOrEqual(290);
});

test("los puntos vencidos no se pueden usar en la tienda", async ({ playwright }) => {
  await setBalance(300);
  // Todo su saldo venció ayer (lib/loyalty-expiry.ts).
  await db.loyaltyWalletEntry.updateMany({
    where: { customerId: anaId, points: { gt: 0 } },
    data: { expiresAt: new Date(Date.now() - 86_400_000) },
  });
  const ana = await playwright.request.newContext();
  await signIn(ana, ANA);
  expect((await quotePoints(ana)).error).toMatch(/No tiene puntos/);
  expect(await balance()).toBe(0);
  expect((await order(ana, { usePoints: true, expectedTotal: 380 })).error).toMatch(/No tiene puntos/);
  await ana.dispose();
});
