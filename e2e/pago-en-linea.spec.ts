import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import { expect, test, type APIRequestContext } from "@playwright/test";
import { db, expectSaleRegistered, hashPassword, loginAdmin, loginPin, PIN, stockOf, addFromProduct, openFold, openOrder, chooseDelivery, continueOrder } from "./helpers";
import { CLIP_MOCK_PORT, PUBLIC_PORT } from "../playwright.config";

// Pago en línea con Clip (lib/online-payments.ts) contra un simulador local
// de su API: Clip no tiene modo de prueba para esta página de pago.
const PUBLIC = `http://127.0.0.1:${PUBLIC_PORT}`;
const MOCK = `http://127.0.0.1:${CLIP_MOCK_PORT}`;
const BRANCH = "branch-principal";
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const API_KEY = `e2e-api-${STAMP}`;
const SECRET = `e2e-secreto-${STAMP}`;
const AUTH = `Basic ${Buffer.from(`${API_KEY}:${SECRET}`).toString("base64")}`;
const CAMA = `Cama Clip ${STAMP}`;

type Checkout = { id: string; status: string; receipt: string | null; amount: number; body: Record<string, unknown> };
const checkouts = new Map<string, Checkout>();
const refunds: { reference: { type: string; id: string }; amount: number; key: string }[] = [];
let refundMode: "ok" | "sin-saldo" | "caido" = "ok";
let createMode: "ok" | "caido" = "ok";
let mock: Server;
let branchBefore: Record<string, unknown> = {};
let variantId = "";
let stockId = "";
let phoneSeq = 0;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const b = await db.branch.findUniqueOrThrow({ where: { id: BRANCH } });
  branchBefore = { onlineStoreEnabled: b.onlineStoreEnabled, storePickupEnabled: b.storePickupEnabled, storeLaunchAt: b.storeLaunchAt };
  await db.branch.update({ where: { id: BRANCH }, data: { onlineStoreEnabled: true, storePickupEnabled: true, storeLaunchAt: null } });

  const category = await db.productCategory.create({ data: { name: `Clip ${STAMP}`, businessUnit: "PET_SHOP" } });
  const stockCategory = await db.ingredientCategory.upsert({ where: { name: "Pet Shop" }, update: {}, create: { name: "Pet Shop" } });
  const item = await db.ingredient.create({
    data: { name: `${CAMA} — Única`, categoryId: stockCategory.id, kind: "ATOMICO", baseUnit: "PIEZA", purchaseUnit: "PIEZA" },
  });
  stockId = item.id;
  await db.inventoryStock.create({ data: { ingredientId: item.id, stockLocationId: "stock-branch-principal", quantity: 9 } });
  const product = await db.product.create({
    data: {
      name: CAMA,
      categoryId: category.id,
      type: "REVENTA_DIRECTA",
      isPerishable: false,
      variants: { create: [{ name: "Única", price: 349.5, stockItemId: item.id }] },
      branchProducts: { create: { branchId: BRANCH } },
    },
    include: { variants: true },
  });
  variantId = product.variants[0].id;

  mock = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const json = (status: number, data: unknown) => {
        res.writeHead(status, { "Content-Type": "application/json" });
        res.end(JSON.stringify(data));
      };
      const path = req.url ?? "";
      // La página donde paga el cliente.
      const pay = path.match(/^\/pagar\/([\w-]+)(\/ok)?$/);
      if (pay) {
        const c = checkouts.get(pay[1])!;
        if (!pay[2]) {
          res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
          return res.end(`<h1>Clip simulado</h1><a href="${path}/ok">Pagar</a>`);
        }
        c.status = "CHECKOUT_COMPLETED";
        c.receipt = `R${c.id.slice(0, 7)}`;
        res.writeHead(302, { Location: (c.body.redirection_url as { success: string }).success });
        return res.end();
      }
      if (req.headers.authorization !== AUTH) return json(401, { message: "Unauthorized" });
      const body = raw ? JSON.parse(raw) : {};
      if (req.method === "POST" && path === "/v2/checkout") {
        if (createMode === "caido") return json(500, { message: "boom" });
        const id = randomUUID();
        checkouts.set(id, { id, status: "CHECKOUT_CREATED", receipt: null, amount: body.amount, body });
        return json(200, { payment_request_id: id, status: "CHECKOUT_CREATED", payment_request_url: `${MOCK}/pagar/${id}` });
      }
      const get = path.match(/^\/v2\/checkout\/([\w-]+)$/);
      if (get) {
        const c = checkouts.get(get[1]);
        if (!c) return json(404, { message: "Not found" });
        return json(200, {
          payment_request_id: c.id,
          status: c.status,
          amount: c.amount,
          currency: "MXN",
          metadata: c.body.metadata,
          ...(c.receipt ? { receipt_no: c.receipt } : {}),
        });
      }
      if (req.method === "POST" && path === "/refunds") {
        refunds.push({ reference: body.reference, amount: body.amount, key: String(req.headers["idempotency-key"] ?? "") });
        if (refundMode === "sin-saldo") return json(409, { status: "declined", status_message: "Insufficient balance" });
        if (refundMode === "caido") return req.socket.destroy();
        return json(200, { id: randomUUID(), status: "approved", amount: body.amount });
      }
      json(404, {});
    });
  });
  await new Promise<void>((resolve) => mock.listen(CLIP_MOCK_PORT, "127.0.0.1", resolve));
});

test.afterAll(async () => {
  await db.clipConfig.updateMany({ data: { enabled: false, apiKey: null, secretKey: null, lastError: null, lastErrorAt: null } });
  await db.product.updateMany({ where: { name: CAMA }, data: { isActive: false } });
  await db.branch.update({ where: { id: BRANCH }, data: branchBefore });
  await new Promise((resolve) => mock.close(resolve));
});

const orderData = (extra: Record<string, unknown> = {}) => ({
  items: [{ variantId, quantity: 1 }],
  fulfillment: "RECOGER",
  name: "Clienta Clip",
  phone: `3${String(phoneSeq++)}${STAMP}`,
  privacyAccepted: true,
  payment: "EN_LINEA",
  ...extra,
});

async function newOrder(request: APIRequestContext) {
  const res = await request.post(`${PUBLIC}/api/tienda/pedido`, { data: orderData() });
  const data = await res.json();
  expect(data, JSON.stringify(data)).toMatchObject({ ok: true });
  const id = String(data.paymentUrl).split("/").pop()!;
  return { folio: data.folio as string, token: data.publicToken as string, checkout: checkouts.get(id)! };
}

const orderOf = (folio: string) =>
  db.onlineOrder.findFirstOrThrow({ where: { folio }, orderBy: { createdAt: "desc" }, include: { onlinePayment: true, voucher: true } });

const webhook = (request: APIRequestContext, id: string) =>
  request.post(`${PUBLIC}/api/tienda/clip`, { data: { id, origin: "checkout-api", event_type: "UPDATE" } });

async function available(request: APIRequestContext) {
  const { variants } = await (await request.get(`${PUBLIC}/api/tienda/carrito?ids=${variantId}`)).json();
  return variants[0].available as number;
}


test("apagado, la tienda sigue cobrando al recibir y rechaza pagos en línea", async ({ request, page }) => {
  const res = await request.post(`${PUBLIC}/api/tienda/pedido`, { data: orderData() });
  expect(res.status()).toBe(400);
  expect((await res.json()).error).toMatch(/pago en línea no está disponible/);
  await page.goto(`${PUBLIC}/terminos`);
  await page.getByText("Pedidos, entrega y pago").click();
  await expect(page.getByText(/No cobramos nada en línea/)).toBeVisible();
});

test("Configuración: claves cifradas, sin mandarlas al navegador, y probar conexión", async ({ page }) => {
  await loginAdmin(page);
  await page.goto("/configuracion/pago-en-linea");
  await page.getByLabel("Ofrecer pago en línea en la tienda").check();
  const save = page.getByRole("button", { name: "Guardar", exact: true });
  await save.click();
  await expect(page.getByText(/escribe la clave API y la clave secreta/)).toBeVisible();

  await page.getByLabel("Clave API").fill(`test_${API_KEY}`);
  await page.getByLabel("Clave secreta").fill("incorrecta-123");
  await save.click();
  await expect(page.getByText(/es de prueba \(test_\)/)).toBeVisible();

  await page.getByLabel("Clave API").fill(API_KEY);
  await save.click();
  await expect(page.getByText("Activo en la tienda")).toBeVisible();
  await page.getByRole("button", { name: "Probar conexión" }).click();
  await expect(page.getByText(/Clip rechazó las claves/).first()).toBeVisible();

  await page.getByLabel("Clave secreta").fill(SECRET);
  await save.click();
  await expect(page.getByLabel("Clave secreta")).toHaveValue("");
  await page.getByRole("button", { name: "Probar conexión" }).click();
  await expect(page.getByText("Conexión con Clip correcta.")).toBeVisible();

  const saved = await db.clipConfig.findUniqueOrThrow({ where: { branchId: BRANCH } });
  expect(JSON.stringify(saved)).not.toContain(SECRET);
  expect(JSON.stringify(saved)).not.toContain(API_KEY);
  const html = await (await page.request.get("/configuracion/pago-en-linea")).text();
  for (const secret of [SECRET, API_KEY, saved.apiKey!, saved.secretKey!]) expect(html).not.toContain(secret);
  const log = await db.auditLog.findMany({ where: { entityId: "Pago en línea" } });
  expect(log.length).toBeGreaterThan(0);
  expect(JSON.stringify(log)).not.toContain(saved.secretKey!);
});

test("comprar pagando en línea: va a Clip, regresa pagado y en caja no se cobra otra vez", async ({ page }) => {
  const product = await db.productVariant.findUniqueOrThrow({ where: { id: variantId } });
  await page.goto(`${PUBLIC}/tienda/producto/${product.productId}`);
  await openFold(page, "Entrega y pago");
  await expect(page.getByText(/Pagas en línea(,| o) al/)).toBeVisible();
  await addFromProduct(page);
  await page.goto(`${PUBLIC}/tienda/carrito?pedir=1`);
  await chooseDelivery(page, /Recoger en tienda/);
  await page.getByLabel("Tu nombre").fill("Rosa Clip");
  await page.getByLabel("Tu WhatsApp").fill(`39${STAMP}`);
  await continueOrder(page);
  await expect(page.getByRole("radio", { name: /^Al recoger/ })).toBeChecked();
  await page.getByRole("radio", { name: /En línea, ahora/ }).check();
  await expect(page.getByRole("button", { name: "Ir a pagar · $349.50" })).toBeVisible();
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Ir a pagar" }).click();
  await expect(page.getByRole("heading", { name: "Clip simulado" })).toBeVisible();

  const order = await db.onlineOrder.findFirstOrThrow({ where: { phone: `39${STAMP}` }, include: { onlinePayment: true } });
  expect(order.status).toBe("POR_PAGAR");
  const sent = checkouts.get(order.onlinePayment!.clipRequestId!)!.body;
  expect(sent).toMatchObject({
    amount: 349.5,
    currency: "MXN",
    metadata: { external_reference: order.folio },
    custom_payment_options: { payment_method_types: ["debit", "credit"] },
    webhook_url: `${PUBLIC}/api/tienda/clip`,
  });
  // Ni nombre ni teléfono del cliente salen hacia Clip.
  expect(JSON.stringify(sent)).not.toMatch(new RegExp(`Rosa|${STAMP}`));

  // Si vuelve al carrito sin pagar, sigue lleno y se le recuerda el pedido.
  await page.goto(`${PUBLIC}/tienda/carrito`);
  await expect(page.getByText("Tienes un pedido esperando tu pago.")).toBeVisible();
  await page.getByRole("link", { name: "Ver y pagar" }).click();
  await expect(page.getByRole("heading", { name: "Falta tu pago" })).toBeVisible();
  await page.getByRole("link", { name: "Pagar $349.50" }).click();
  await page.getByRole("link", { name: "Pagar" }).click();
  // Recién pagado se celebra una vez; al recargar, solo dice cómo va.
  await expect(page.getByRole("heading", { name: "¡Listo, Rosa!" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Recibimos tu pedido" })).toBeVisible();
  await expect(page.getByTestId("pedido-pagado")).toContainText("$349.50");
  await expect(page.getByText(/Al recoger pagas/)).toHaveCount(0);
  await page.goto(`${PUBLIC}/tienda/carrito`);
  await expect(page.getByRole("heading", { name: "Tu carrito tiene hambre" })).toBeVisible();

  const paid = await orderOf(order.folio);
  expect(paid.status).toBe("NUEVO");
  expect(paid.voucher?.balance.toNumber()).toBe(349.5);

  await loginPin(page, PIN.ana);
  await page.evaluate(() => localStorage.clear());
  await page.goto("/pedidos");
  await expect(await openOrder(page, order.folio)).toContainText("Ya pagó en línea");
  const before = await stockOf(stockId);
  await (await openOrder(page, order.folio)).getByRole("link", { name: "Entregar" }).click();
  await page.waitForURL(/\/pos$/);
  await expect(page.getByText(`Pedido ${order.folio} cargado: ya está pagado en línea.`)).toBeVisible();
  await page.getByRole("button", { name: "Cobrar" }).click();
  const vale = page.getByTestId("vale-checkout");
  await expect(vale).toContainText(`Pago en línea del pedido ${order.folio}: paga $349.50`);

  // Si alguien quita el pago por error, la caja no deja cobrarle otra vez.
  await vale.getByRole("button", { name: /Quitar/ }).click();
  await page.getByRole("button", { name: "Exacto" }).click();
  await page.getByRole("button", { name: /^Cobrar \$349\.50/ }).click();
  await expect(page.getByText(new RegExp(`${order.folio} ya se pagó en línea`)).first()).toBeVisible();
  expect((await orderOf(order.folio)).status).toBe("NUEVO");

  await page.evaluate(() => localStorage.clear());
  await page.goto("/pedidos");
  await (await openOrder(page, order.folio)).getByRole("link", { name: "Entregar" }).click();
  await page.waitForURL(/\/pos$/);
  await page.getByRole("button", { name: "Cobrar" }).click();
  await expect(vale).toContainText("paga $349.50");
  await page.getByRole("button", { name: /^Cobrar \$/ }).last().click();
  await expectSaleRegistered(page);
  const done = await db.onlineOrder.findUniqueOrThrow({ where: { id: order.id }, include: { voucher: true, sale: { include: { payments: true } } } });
  expect(done.status).toBe("ENTREGADO");
  expect(done.voucher?.balance.toNumber()).toBe(0);
  expect(done.sale?.payments.map((p) => [p.method, p.amount.toNumber()])).toEqual([["VALE", 349.5]]);
  expect(await stockOf(stockId)).toBe(before - 1);
});

test("un aviso falso no marca nada; los repetidos pagan una sola vez", async ({ request }) => {
  const { folio, token, checkout } = await newOrder(request);
  expect((await webhook(request, checkout.id)).status()).toBe(200);
  expect((await webhook(request, "no-existe-123")).status()).toBe(200);
  await expect.poll(async () => (await orderOf(folio)).onlinePayment!.lastCheckedAt).not.toBeNull();
  expect(await orderOf(folio)).toMatchObject({ status: "POR_PAGAR", voucherId: null });

  // Un monto que no coincide tampoco se da por pagado.
  checkout.status = "CHECKOUT_COMPLETED";
  checkout.amount = 1;
  await new Promise((r) => setTimeout(r, 1100));
  await webhook(request, checkout.id);
  await expect.poll(async () => (await orderOf(folio)).onlinePayment!.lastError).toMatch(/no coincide/);
  expect((await orderOf(folio)).status).toBe("POR_PAGAR");

  checkout.amount = 349.5;
  checkout.receipt = "RDOBLE1";
  const vouchers = await db.voucher.count();
  await new Promise((r) => setTimeout(r, 1100));
  await Promise.all([webhook(request, checkout.id), webhook(request, checkout.id), request.get(`${PUBLIC}/tienda/pedido/${token}`)]);
  await expect.poll(async () => (await orderOf(folio)).status).toBe("NUEVO");
  expect((await orderOf(folio)).onlinePayment).toMatchObject({ status: "PAGADO", receiptNo: "RDOBLE1", lastError: null });
  expect(await db.voucher.count()).toBe(vouchers + 1);
});

test("si no paga a tiempo se cancela solo y la pieza vuelve a la tienda", async ({ request, page }) => {
  const before = await available(request);
  const { folio, token, checkout } = await newOrder(request);
  expect(await available(request)).toBe(before - 1);

  await loginPin(page, PIN.ana);
  await page.goto("/pedidos");
  await expect(page.getByText(folio)).toHaveCount(0);
  await page.goto("/pedidos?estado=pagos");
  await expect(await openOrder(page, folio)).toContainText("No lo prepares todavía");

  checkout.status = "CHECKOUT_EXPIRED";
  await page.goto(`${PUBLIC}/tienda/pedido/${token}`);
  await expect(page.getByRole("heading", { name: "Pedido cancelado" })).toBeVisible();
  await expect(page.getByText(/No se te cobró nada/)).toBeVisible();
  expect(await available(request)).toBe(before);
  expect((await orderOf(folio)).onlinePayment!.status).toBe("VENCIDO");
});

test("con cupón: Clip cobra el total con descuento, vencer lo libera y en caja coincide", async ({ request, page }) => {
  const coupon = await db.discountCode.create({ data: { code: `CLIP${STAMP}`, type: "PORCENTAJE", value: 10 } });
  const customer = await db.customer.create({
    data: { name: `Cupón Clip ${STAMP}`, phone: `30${STAMP}`, passwordHash: hashPassword("perrito-feliz-1"), passwordSetAt: new Date() },
  });
  await db.discountCode.update({ where: { id: coupon.id }, data: { customerId: customer.id } });
  expect((await request.post(`${PUBLIC}/api/cuenta/entrar`, { data: { phone: customer.phone, password: "perrito-feliz-1" } })).status()).toBe(200);
  const buy = async () => {
    const res = await request.post(`${PUBLIC}/api/tienda/pedido`, {
      data: orderData({ phone: customer.phone, couponCode: coupon.code, expectedTotal: 314.55 }),
    });
    const data = await res.json();
    expect(data, JSON.stringify(data)).toMatchObject({ ok: true });
    return { folio: data.folio as string, token: data.publicToken as string, checkout: checkouts.get(String(data.paymentUrl).split("/").pop()!)! };
  };
  const used = async () => (await db.discountCode.findUniqueOrThrow({ where: { id: coupon.id } })).usedAt !== null;

  // 349.50 − 34.95
  const lost = await buy();
  expect(lost.checkout.amount).toBe(314.55);
  expect(await used()).toBe(true);
  lost.checkout.status = "CHECKOUT_EXPIRED";
  await page.goto(`${PUBLIC}/tienda/pedido/${lost.token}`);
  await expect(page.getByRole("heading", { name: "Pedido cancelado" })).toBeVisible();
  expect(await used()).toBe(false);

  const { folio, checkout } = await buy();
  checkout.status = "CHECKOUT_COMPLETED";
  checkout.receipt = "RCUPON1";
  await webhook(request, checkout.id);
  await expect.poll(async () => (await orderOf(folio)).status).toBe("NUEVO");
  expect((await orderOf(folio)).voucher?.balance.toNumber()).toBe(314.55);

  await loginPin(page, PIN.ana);
  await page.evaluate(() => localStorage.clear());
  await page.goto("/pedidos");
  await (await openOrder(page, folio)).getByRole("link", { name: "Entregar" }).click();
  await page.waitForURL(/\/pos$/);
  await page.getByRole("button", { name: "Cobrar" }).click();
  await expect(page.getByTestId("vale-checkout")).toContainText("paga $314.55");
  await page.getByRole("button", { name: /^Cobrar \$/ }).last().click();
  await expectSaleRegistered(page);
  const done = await db.onlineOrder.findUniqueOrThrow({ where: { folio }, include: { voucher: true, sale: true } });
  expect(done.voucher?.balance.toNumber()).toBe(0);
  expect(done.sale?.total.toNumber()).toBe(314.55);
  expect(done.sale?.discountCodeId).toBe(coupon.id);
});

test("con puntos: Clip cobra el total ya con puntos y vencer los regresa", async ({ request, page }) => {
  const customer = await db.customer.create({
    data: {
      name: `Puntos Clip ${STAMP}`,
      phone: `29${STAMP}`,
      passwordHash: hashPassword("perrito-feliz-1"),
      passwordSetAt: new Date(),
      loyaltyBalances: { create: { program: "PET_SHOP", available: 50 } },
      walletEntries: { create: { program: "PET_SHOP", points: 50, reason: "RECALCULO" } },
    },
  });
  const balance = async () => (await db.loyaltyBalance.findFirstOrThrow({ where: { customerId: customer.id } })).available;
  expect((await request.post(`${PUBLIC}/api/cuenta/entrar`, { data: { phone: customer.phone, password: "perrito-feliz-1" } })).status()).toBe(200);
  // Con lo que diga la configuración: el servidor cotiza y Clip cobra eso.
  const items = orderData().items;
  const quote = await (await request.post(`${PUBLIC}/api/tienda/cupon`, { data: { points: true, items } })).json();
  expect(quote, JSON.stringify(quote)).toMatchObject({ ok: true, available: 50 });
  expect(quote.points).toBeGreaterThan(0);
  const expectedTotal = Math.round((quote.subtotal - quote.discount) * 100) / 100;
  const data = await (await request.post(`${PUBLIC}/api/tienda/pedido`, { data: orderData({ phone: customer.phone, usePoints: true, expectedTotal }) })).json();
  expect(data, JSON.stringify(data)).toMatchObject({ ok: true });
  const checkout = checkouts.get(String(data.paymentUrl).split("/").pop()!)!;
  expect(checkout.amount).toBe(expectedTotal);
  expect(await balance()).toBe(50 - quote.points);

  checkout.status = "CHECKOUT_EXPIRED";
  await page.goto(`${PUBLIC}/tienda/pedido/${data.publicToken}`);
  await expect(page.getByTestId("pedido-cancelado")).toContainText(/Tus? .*puntos? ya regres/);
  await page.reload();
  expect(await balance()).toBe(50);
});

test("un pago que llega con el pedido ya cancelado queda por reembolsar", async ({ request, page }) => {
  const { folio, checkout } = await newOrder(request);
  await db.onlineOrder.updateMany({ where: { folio, status: "POR_PAGAR" }, data: { status: "CANCELADO", closedAt: new Date() } });
  checkout.status = "CHECKOUT_COMPLETED";
  checkout.receipt = "RTARDE1";
  await webhook(request, checkout.id);
  await expect.poll(async () => (await orderOf(folio)).onlinePayment!.status).toBe("PAGADO");
  expect((await orderOf(folio)).status).toBe("CANCELADO");

  await loginAdmin(page);
  await page.goto("/pedidos?estado=pagos");
  await expect(await openOrder(page, folio)).toContainText("Falta reembolsar");
  await (await openOrder(page, folio)).getByRole("button", { name: "Reembolsar $349.50" }).click();
  await expect(page.getByText(`${folio}: reembolso hecho.`)).toBeVisible();
  expect(refunds.at(-1)).toMatchObject({ reference: { type: "receipt", id: "RTARDE1" }, amount: 349.5 });
  expect(await orderOf(folio)).toMatchObject({ onlinePayment: { status: "REEMBOLSADO" } });
  expect((await orderOf(folio)).voucher!.balance.toNumber()).toBe(0);
});

test("cancelar un pedido pagado: pide permiso, reembolsa, y si Clip falla se puede reintentar", async ({ request, page }) => {
  const { folio, token, checkout } = await newOrder(request);
  checkout.status = "CHECKOUT_COMPLETED";
  checkout.receipt = "RCANCEL1";
  await request.get(`${PUBLIC}/tienda/pedido/${token}`);
  expect((await orderOf(folio)).status).toBe("NUEVO");
  const cancel = async () => {
    await (await openOrder(page, folio)).getByRole("button", { name: "Cancelar pedido" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("se le reembolsan $349.50");
    await dialog.getByLabel("Motivo").fill("Se maltrató la pieza");
    await dialog.getByRole("button", { name: "Cancelar y reembolsar" }).click();
  };
  const calls = refunds.length;

  // Quien no puede anular ventas tampoco puede devolver dinero.
  await loginPin(page, PIN.luis);
  await page.goto("/pedidos");
  await cancel();
  await expect(page.getByRole("dialog").getByRole("alert").last()).toBeVisible();
  expect((await orderOf(folio)).status).toBe("NUEVO");
  expect(refunds.length).toBe(calls);

  await loginAdmin(page);
  await page.goto("/pedidos");
  refundMode = "sin-saldo";
  await cancel();
  await expect(page.getByText(/Insufficient balance/).first()).toBeVisible();
  expect(await orderOf(folio)).toMatchObject({ status: "CANCELADO", onlinePayment: { status: "PAGADO" } });
  expect((await orderOf(folio)).voucher!.balance.toNumber()).toBe(349.5);
  await page.goto(`${PUBLIC}/tienda/pedido/${token}`);
  await expect(page.getByText(/Te vamos a reembolsar \$349\.50/)).toBeVisible();
  // El motivo va en su renglón, y a quien pagó no se le dice que no se cobró.
  await expect(page.getByText("Motivo: Se maltrató la pieza", { exact: true })).toBeVisible();
  await expect(page.getByText(/No se te cobró nada/)).toHaveCount(0);

  // Sin respuesta: no se sabe si se hizo, y el doble clic no lo repite.
  await page.goto("/pedidos?estado=pagos");
  refundMode = "caido";
  const button = (await openOrder(page, folio)).getByRole("button", { name: "Reembolsar $349.50" });
  await button.click();
  await expect(page.getByText(/No sabemos si Clip hizo el reembolso/).first()).toBeVisible();
  expect((await orderOf(folio)).onlinePayment!.status).toBe("REEMBOLSANDO");
  const afterDown = refunds.length;
  await button.click();
  await expect(page.getByText(/Espera un minuto/)).toBeVisible();
  expect(refunds.length).toBe(afterDown);

  await db.onlinePayment.updateMany({ where: { order: { folio } }, data: { refundRequestedAt: new Date(Date.now() - 120_000) } });
  refundMode = "ok";
  await button.click();
  await expect(page.getByText(`${folio}: reembolso hecho.`)).toBeVisible();
  expect((await orderOf(folio)).onlinePayment!.status).toBe("REEMBOLSADO");
  expect(new Set(refunds.map((r) => r.key)).size).toBe(refunds.length);
  await page.goto(`${PUBLIC}/tienda/pedido/${token}`);
  await expect(page.getByText(/Te reembolsamos \$349\.50/)).toBeVisible();
});

test("si Clip no abre el pago, el pedido se cancela y la pieza no queda apartada", async ({ request }) => {
  const before = await available(request);
  createMode = "caido";
  const res = await request.post(`${PUBLIC}/api/tienda/pedido`, { data: orderData({ name: "Sin Clip" }) });
  createMode = "ok";
  expect(res.status()).toBe(400);
  expect((await res.json()).error).toMatch(/elige pagar al recibir/);
  expect(await available(request)).toBe(before);
});
