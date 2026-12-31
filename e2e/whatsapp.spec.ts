import { createHmac } from "node:crypto";
import { createServer, type Server } from "node:http";
import { expect, test } from "@playwright/test";
import { db, loginAdmin, loginPin, PIN } from "./helpers";
import { PUBLIC_PORT, WHATSAPP_MOCK_PORT } from "../playwright.config";
import { zonedDateKey } from "../lib/time";

// WhatsApp automático (lib/whatsapp.ts) contra un simulador de la Cloud API
// de Meta: configuración, avisos de pedidos, bienvenida, envío diario
// (recordatorios y cumpleaños), webhook de estados y errores.
const PUBLIC = `http://127.0.0.1:${PUBLIC_PORT}`;
const BRANCH = "branch-principal";
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const TOKEN = `EAAG${"x".repeat(40)}${STAMP}TOKENSECRETO`;
const APP_SECRET = "0123456789abcdef0123456789abcdef";
const PHONE_NUMBER_ID = "109876543210987";
// Teléfonos de prueba: el que termina en 0000 "no tiene WhatsApp".
const phone = (suffix: string) => `33${STAMP.slice(0, 4)}${suffix}`;

type Sent = { to: string; template: string; params: string[]; auth: string; path: string };
const sent: Sent[] = [];
let mock: Server;
let counter = 0;
let branchBefore: Record<string, unknown> = {};

function sentTo(to: string, template?: string) {
  return sent.filter((s) => s.to === `52${to}` && (!template || s.template === template));
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const branch = await db.branch.findUniqueOrThrow({ where: { id: BRANCH } });
  branchBefore = {
    onlineStoreEnabled: branch.onlineStoreEnabled,
    whatsappPhone: branch.whatsappPhone,
    birthdayCustomerPercent: branch.birthdayCustomerPercent,
    reminderCafeDays: branch.reminderCafeDays,
  };
  mock = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const json = JSON.parse(body || "{}");
      const params = (json.template?.components?.[0]?.parameters ?? []).map((p: { text: string }) => p.text);
      sent.push({ to: json.to, template: json.template?.name, params, auth: String(req.headers.authorization), path: req.url ?? "" });
      res.setHeader("Content-Type", "application/json");
      if (String(json.to).endsWith("0000")) {
        res.statusCode = 400;
        res.end(JSON.stringify({ error: { message: "Recipient not on WhatsApp", code: 131026 } }));
        return;
      }
      counter += 1;
      res.end(JSON.stringify({ messaging_product: "whatsapp", messages: [{ id: `wamid.E2E${STAMP}${counter}` }] }));
    });
  });
  await new Promise<void>((resolve) => mock.listen(WHATSAPP_MOCK_PORT, "127.0.0.1", resolve));
});

test.afterAll(async () => {
  await db.whatsAppConfig.updateMany({
    data: { enabled: false, accessToken: null, appSecret: null, lastDailyRunKey: null, sendAbandonedCarts: false },
  });
  await db.branch.update({ where: { id: BRANCH }, data: branchBefore });
  await new Promise((resolve) => mock.close(resolve));
});

test("Configuración → WhatsApp: conectar sin mandar el token al navegador y probar", async ({ page }) => {
  await loginAdmin(page);
  await page.goto("/configuracion/whatsapp");
  await expect(page.getByText("Sin conectar")).toBeVisible();
  // Las plantillas para copiarlas en Meta.
  await expect(page.getByText("pedido_recibido", { exact: true })).toBeVisible();

  await page.getByLabel("WhatsApp de la tienda (10 dígitos)").fill("333 111 2222");
  await page.getByLabel("Mandar WhatsApp automáticos").check();
  await page.getByLabel("Phone Number ID").fill(PHONE_NUMBER_ID);
  await page.getByLabel("WhatsApp Business Account ID").fill("123456789012345");
  await page.getByLabel("Token de acceso (usuario del sistema)").fill(TOKEN);
  await page.getByLabel("Clave secreta de la app (App Secret)").fill(APP_SECRET);
  await page.getByLabel("Recordatorios de recompra").check();
  await page.getByRole("checkbox", { name: /^Cumpleaños/ }).check();
  await page.getByRole("button", { name: "Guardar" }).first().click();
  await expect(page.getByText("Conectado", { exact: true })).toBeVisible();

  const config = await db.whatsAppConfig.findUniqueOrThrow({ where: { branchId: BRANCH } });
  expect(config).toMatchObject({ enabled: true, phoneNumberId: PHONE_NUMBER_ID, accessToken: TOKEN, appSecret: APP_SECRET, sendReminders: true });
  expect((await db.branch.findUniqueOrThrow({ where: { id: BRANCH } })).whatsappPhone).toBe("3331112222");

  // Ni el token ni la clave llegan al navegador, en ninguna pantalla.
  for (const path of ["/configuracion/whatsapp", "/pos", "/clientes"]) {
    const html = await (await page.request.get(path)).text();
    expect(html, path).not.toContain(TOKEN);
    expect(html, path).not.toContain(APP_SECRET);
  }
  await expect(page.getByLabel("Token de acceso (usuario del sistema)")).toHaveAttribute("placeholder", /termina en …RETO/);

  await page.getByLabel("Mandar prueba a").fill(phone("1111"));
  await page.getByRole("button", { name: "Mandar prueba" }).click();
  await expect(page.getByText("Prueba enviada. Revisa ese WhatsApp.")).toBeVisible();
  const [test] = sentTo(phone("1111"), "hello_world");
  expect(test.auth).toBe(`Bearer ${TOKEN}`);
  expect(test.path).toBe(`/v23.0/${PHONE_NUMBER_ID}/messages`);
});

let productVariantId = "";
let orderToken = "";

test("pedido en línea: recibido y listo salen solos; el cliente escribe al número de la tienda", async ({ page, request }) => {
  const category = await db.productCategory.create({ data: { name: `WA Pet ${STAMP}`, businessUnit: "PET_SHOP" } });
  const product = await db.product.create({
    data: {
      name: `Pelota WA ${STAMP}`,
      categoryId: category.id,
      type: "REVENTA_DIRECTA",
      isPerishable: false,
      variants: { create: { name: "Única", price: 100 } },
      branchProducts: { create: { branchId: BRANCH } },
    },
    include: { variants: true },
  });
  productVariantId = product.variants[0].id;
  const stockCategory = await db.ingredientCategory.upsert({ where: { name: "Pet Shop" }, update: {}, create: { name: "Pet Shop" } });
  const item = await db.ingredient.create({
    data: { name: `Pelota WA ${STAMP} — Única`, categoryId: stockCategory.id, kind: "ATOMICO", baseUnit: "PIEZA", purchaseUnit: "PIEZA" },
  });
  await db.productVariant.update({ where: { id: productVariantId }, data: { stockItemId: item.id } });
  await db.inventoryStock.create({ data: { ingredientId: item.id, stockLocationId: "stock-branch-principal", quantity: 10 } });
  await db.branch.update({ where: { id: BRANCH }, data: { onlineStoreEnabled: true, storePickupEnabled: true } });

  const res = await request.post(`${PUBLIC}/api/tienda/pedido`, {
    data: {
      items: [{ variantId: productVariantId, quantity: 1 }],
      fulfillment: "RECOGER",
      name: "María José Pérez",
      phone: phone("2222"),
      privacyAccepted: true,
    },
  });
  expect(res.status()).toBe(200);
  // Si el pedido no entró (p. ej. por el límite por hora), que falle aquí y no más adelante.
  expect(res.ok(), await res.text()).toBe(true);
  const { folio, publicToken } = await res.json();
  orderToken = publicToken;
  await expect.poll(() => sentTo(phone("2222"), "pedido_recibido").length).toBe(1);
  const [received] = sentTo(phone("2222"), "pedido_recibido");
  expect(received.params.slice(0, 3)).toEqual(["María", folio, "Pata de Perro"]);
  expect(received.params[3]).toMatch(new RegExp(`/tienda/pedido/${publicToken}$`));

  // "Escríbenos" lleva al WhatsApp de la tienda.
  await page.goto(`${PUBLIC}/tienda/pedido/${publicToken}`);
  await expect(page.getByRole("link", { name: "¿Cambiar o cancelar? Escríbenos" })).toHaveAttribute("href", /wa\.me\/523331112222/);
  // Con los avisos encendidos se promete el aviso.
  await expect(page.getByText("Te avisamos por WhatsApp cuando esté listo.")).toBeVisible();

  await loginPin(page, PIN.luis);
  await page.goto("/pedidos");
  const card = page.locator("li").filter({ hasText: folio });
  await expect(card.getByText(/Pedido en línea recibido.*enviado/)).toBeVisible();
  // Ya salió solo: el botón manual queda como "Escribirle".
  await expect(card.getByRole("link", { name: "Escribirle por WhatsApp" })).toBeVisible();
  await card.getByRole("button", { name: "Marcar listo para recoger" }).click();
  await expect.poll(() => sentTo(phone("2222"), "pedido_listo").length).toBe(1);
  await expect(card.getByText(/Pedido listo para recoger.*enviado/)).toBeVisible();
  // Doble aviso no: marcar listo otra vez no es posible y no repite.
  expect(sentTo(phone("2222"), "pedido_listo")).toHaveLength(1);
});

test("webhook de Meta: verificación, firma y estados", async ({ request }) => {
  const config = await db.whatsAppConfig.findUniqueOrThrow({ where: { branchId: BRANCH } });
  const verify = await request.get(
    `${PUBLIC}/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=${config.verifyToken}&hub.challenge=4242`
  );
  expect(verify.status()).toBe(200);
  expect(await verify.text()).toBe("4242");
  expect((await request.get(`${PUBLIC}/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=otro&hub.challenge=1`)).status()).toBe(403);

  const order = await db.onlineOrder.findUniqueOrThrow({ where: { publicToken: orderToken }, include: { whatsappMessages: true } });
  const received = order.whatsappMessages.find((m) => m.kind === "PEDIDO_RECIBIDO")!;
  const body = JSON.stringify({
    object: "whatsapp_business_account",
    entry: [{ changes: [{ field: "messages", value: { statuses: [{ id: received.waMessageId, status: "read" }] } }] }],
  });
  const signature = `sha256=${createHmac("sha256", APP_SECRET).update(body).digest("hex")}`;

  const forged = await request.post(`${PUBLIC}/api/whatsapp/webhook`, {
    data: body,
    headers: { "content-type": "application/json", "x-hub-signature-256": "sha256=00" },
  });
  expect(forged.status()).toBe(401);
  expect((await db.whatsAppMessage.findUniqueOrThrow({ where: { id: received.id } })).status).toBe("ENVIADO");

  const ok = await request.post(`${PUBLIC}/api/whatsapp/webhook`, {
    data: body,
    headers: { "content-type": "application/json", "x-hub-signature-256": signature },
  });
  expect(ok.status()).toBe(200);
  expect((await db.whatsAppMessage.findUniqueOrThrow({ where: { id: received.id } })).status).toBe("LEIDO");
});

test("número sin WhatsApp: queda fallido y el pedido ofrece avisar a mano", async ({ page, request }) => {
  const res = await request.post(`${PUBLIC}/api/tienda/pedido`, {
    data: {
      items: [{ variantId: productVariantId, quantity: 1 }],
      fulfillment: "RECOGER",
      name: "Sin Whats",
      phone: phone("0000"),
      privacyAccepted: true,
    },
  });
  // Si el pedido no entró (p. ej. por el límite por hora), que falle aquí y no más adelante.
  expect(res.ok(), await res.text()).toBe(true);
  const { folio } = await res.json();
  await expect
    .poll(async () => (await db.whatsAppMessage.findFirst({ where: { onlineOrder: { folio } } }))?.status ?? null)
    .toBe("FALLIDO");
  await loginPin(page, PIN.luis);
  await page.goto("/pedidos");
  const card = page.locator("li").filter({ hasText: folio });
  await expect(card.getByText(/no tiene WhatsApp/)).toBeVisible();
  await expect(card.getByRole("link", { name: "Avisar que lo recibimos" })).toBeVisible();

  // Reintentar desde Configuración vuelve a fallar: ahora se dice en pantalla.
  const failed = await db.whatsAppMessage.findFirstOrThrow({ where: { onlineOrder: { folio } } });
  await loginAdmin(page);
  await page.goto("/configuracion/whatsapp");
  const item = page.locator("li").filter({ hasText: folio }).filter({ has: page.getByRole("button", { name: "Reintentar" }) });
  await item.getByRole("button", { name: "Reintentar" }).click();
  await expect(page.getByText(/^No se pudo reenviar: /)).toBeVisible();
  await expect(page.getByText("Reintento enviado.")).toHaveCount(0);
  expect((await db.whatsAppMessage.findUniqueOrThrow({ where: { id: failed.id } })).status).toBe("FALLIDO");
});

test("alta en Clientes con permiso de WhatsApp: le llega su tarjeta con su cupón de bienvenida ya activo", async ({ page }) => {
  await loginAdmin(page);
  await page.goto("/clientes/nuevo");
  await page.getByLabel("Nombre").fill(`Lucía WA ${STAMP}`);
  await page.getByLabel("Teléfono").fill(phone("3333"));
  await page.getByLabel("Acepta recibir WhatsApp").check();
  await page.getByRole("button", { name: "Crear cliente" }).click();
  await expect(page.getByText("Tarjeta enviada por WhatsApp")).toBeVisible();
  const customer = await db.customer.findFirstOrThrow({ where: { phone: phone("3333") }, include: { discountCodes: true } });
  expect(customer.whatsappOptInAt).not.toBeNull();
  // El alta en caja lo valida: el cupón nace activo y va en el mensaje.
  expect(customer.discountCodes[0]).toMatchObject({ isActive: true, awaitsFirstSale: false });
  const welcome = [...sentTo(phone("3333"), "tarjeta_bienvenida"), ...sentTo(phone("3333"), "tarjeta_lealtad")];
  expect(welcome).toHaveLength(1);
  expect(welcome[0].params[0]).toBe("Lucía");

  // Sin permiso no sale nada solo; el botón la manda cuando el cliente la pide.
  await page.goto("/clientes/nuevo");
  await page.getByLabel("Nombre").fill(`Pedro WA ${STAMP}`);
  await page.getByLabel("Teléfono").fill(phone("4444"));
  await page.getByRole("button", { name: "Crear cliente" }).click();
  await expect(page.getByRole("button", { name: "Enviar tarjeta por WhatsApp" })).toBeVisible();
  expect(sentTo(phone("4444"))).toHaveLength(0);
  await page.getByRole("button", { name: "Enviar tarjeta por WhatsApp" }).click();
  await expect(page.getByText("Tarjeta enviada por WhatsApp", { exact: true })).toBeVisible();
  expect(sentTo(phone("4444"), "tarjeta_lealtad")).toHaveLength(1);
});

test("envío diario: recordatorio y cumpleaños solo a quien aceptó, sin repetir", async ({ page }) => {
  const shift = await db.shift.findFirstOrThrow({ orderBy: { openedAt: "desc" } });
  const cafeCategory = await db.productCategory.create({ data: { name: `WA Café ${STAMP}`, businessUnit: "CAFE" } });
  const coffee = await db.product.create({
    data: { name: `Cortado WA ${STAMP}`, categoryId: cafeCategory.id, type: "REVENTA_DIRECTA", variants: { create: { name: "U", price: 50 } } },
    include: { variants: true },
  });
  const longAgo = new Date(Date.now() - 400 * 86_400_000);
  // Hoy en la zona de la sucursal, no en la del equipo que corre la prueba:
  // en CI (UTC) entre medianoche UTC y la de México ya era "mañana" y el
  // cumpleaños no salía.
  const [year, month, day] = zonedDateKey(new Date()).split("-").map(Number);
  const birthday = new Date(Date.UTC(year - 30, month - 1, day, 12));
  const make = (name: string, suffix: string, optIn: boolean, birthDate: Date | null = null) =>
    db.customer.create({
      data: {
        name: `${name} ${STAMP}`,
        phone: phone(suffix),
        whatsappOptInAt: optIn ? longAgo : null,
        birthDate,
        birthDateSetAt: birthDate ? longAgo : null,
      },
    });
  const away = await make("Andrés", "5555", true);
  const awayNoOptIn = await make("Bruno", "6666", false);
  await make("Carla", "7777", true, birthday);
  for (const c of [away, awayNoOptIn]) {
    await db.sale.create({
      data: {
        branchId: BRANCH,
        shiftId: shift.id,
        employeeId: shift.cashierId,
        customerId: c.id,
        status: "COMPLETADA",
        subtotal: 50,
        total: 50,
        createdAt: new Date(Date.now() - 40 * 86_400_000),
        items: { create: { productVariantId: coffee.variants[0].id, quantity: 1, unitPrice: 50, lineTotal: 50 } },
      },
    });
  }
  await db.branch.update({ where: { id: BRANCH }, data: { reminderCafeDays: 30, birthdayCustomerPercent: 10 } });

  await loginAdmin(page);
  await page.goto("/configuracion/whatsapp");
  await page.getByRole("button", { name: "Revisar recordatorios y cumpleaños ahora" }).click();
  await expect(page.getByText(/^Listo: \d+ recordatorio/)).toBeVisible();

  const [reminder] = sentTo(phone("5555"), "recordatorio_cafe");
  expect(reminder.params[0]).toBe("Andrés");
  expect(sentTo(phone("6666"))).toHaveLength(0);
  const [bday] = sentTo(phone("7777"), "cumpleanos_cliente");
  expect(bday.params[0]).toBe("Carla");
  expect(bday.params[2]).toBe("10% en Cafetería");
  // Ya atendido: no vuelve a la lista de Recordatorios.
  expect(await db.customerReminder.count({ where: { customerId: away.id, action: "ENVIADO" } })).toBe(1);

  // Otra vez: no repite.
  await page.getByRole("button", { name: "Revisar recordatorios y cumpleaños ahora" }).click();
  await expect(page.getByText(/^Listo: 0 recordatorio\(s\) y 0 felicitación/)).toBeVisible();
  expect(sentTo(phone("5555"))).toHaveLength(1);
  expect(sentTo(phone("7777"))).toHaveLength(1);

  // En Cumpleaños se ve que ya salió.
  await page.goto("/clientes/cumpleanos");
  await expect(page.getByText("WhatsApp enviado").first()).toBeVisible();
});

test("avísame cuando llegue: sale solo al haber existencia; si falla, queda para mandarlo a mano", async ({ page }) => {
  // productVariantId (Pelota WA) se creó en la prueba del pedido y tiene existencia.
  const product = await db.productVariant.findUniqueOrThrow({ where: { id: productVariantId }, include: { product: true } });
  await db.branch.update({ where: { id: BRANCH }, data: { onlineStoreEnabled: true } });
  const ok = await db.stockAlert.create({ data: { productVariantId, phone: phone("8888"), name: `Dana Aviso ${STAMP}` } });
  const bad = await db.stockAlert.create({ data: { productVariantId, phone: phone("0000"), name: `Elisa Aviso ${STAMP}` } });

  await loginAdmin(page);
  await page.goto("/clientes/avisame");
  await expect(page.getByText(/WhatsApp automático encendido: el aviso sale solo/)).toBeVisible();
  await page.getByRole("button", { name: "Mandar avisos por WhatsApp ahora" }).click();
  await expect(page.getByText(/^Listo: \d+ avisos? enviados?\.$/)).toBeVisible();

  const [msg] = sentTo(phone("8888"), "aviso_existencia");
  expect(msg.params[0]).toBe("Dana");
  expect(msg.params[1]).toBe(product.product.name);
  expect((await db.stockAlert.findUniqueOrThrow({ where: { id: ok.id } })).notifiedHow).toBe("AUTOMATICO");
  // Número sin WhatsApp: no se marca, queda en "Ya llegó" con su link.
  expect((await db.stockAlert.findUniqueOrThrow({ where: { id: bad.id } })).notifiedAt).toBeNull();
  await page.reload();
  const row = page.getByTestId("avisame-row").filter({ hasText: `Elisa Aviso ${STAMP}` });
  await expect(row.getByRole("link", { name: "Avisar por WhatsApp" })).toBeVisible();
  // Y no se reintenta solo.
  const before = sentTo(phone("0000"), "aviso_existencia").length;
  await page.getByRole("button", { name: "Mandar avisos por WhatsApp ahora" }).click();
  await expect(page.getByText("Listo: 0 avisos enviados.")).toBeVisible();
  expect(sentTo(phone("0000"), "aviso_existencia")).toHaveLength(before);
  await db.stockAlert.update({ where: { id: bad.id }, data: { cancelledAt: new Date() } });
});

test("carrito sin terminar: sale solo a quien aceptó WhatsApp, con el link a su carrito", async ({ page }) => {
  await db.whatsAppConfig.update({ where: { branchId: BRANCH }, data: { sendAbandonedCarts: true } });
  const optedIn = await db.customer.create({
    data: { name: `Fer Carrito ${STAMP}`, phone: phone("3131"), whatsappOptInAt: new Date(Date.now() - 86_400_000) },
  });
  const lines = [{ variantId: productVariantId, quantity: 1 }];
  const yes = await db.savedCart.create({
    data: { phone: phone("3131"), name: "Fer Carrito", customerId: optedIn.id, lines, subtotal: 100 },
  });
  const no = await db.savedCart.create({ data: { phone: phone("3232"), name: `Gil Carrito ${STAMP}`, lines, subtotal: 100 } });
  await db.$executeRaw`UPDATE saved_carts SET "updatedAt" = now() - interval '4 hours' WHERE id IN (${yes.id}, ${no.id})`;

  await loginAdmin(page);
  await page.goto("/clientes/carritos");
  await page.getByRole("button", { name: "Mandar recordatorios por WhatsApp ahora" }).click();
  await expect(page.getByText(/^Listo: \d+ recordatorios? enviados?\.$/)).toBeVisible();

  const [msg] = sentTo(phone("3131"), "carrito_pendiente");
  expect(msg.params[0]).toBe("Fer");
  expect(msg.params[3]).toContain(`/tienda/carrito?recuperar=${yes.token}`);
  expect((await db.savedCart.findUniqueOrThrow({ where: { id: yes.id } })).remindedHow).toBe("AUTOMATICO");
  // Sin permiso de WhatsApp: no sale solo, queda para recordarle a mano.
  expect(sentTo(phone("3232"))).toHaveLength(0);
  await page.reload();
  await expect(page.getByTestId("carrito-row").filter({ hasText: `Gil Carrito ${STAMP}` })).toBeVisible();
  await expect(page.getByTestId("carrito-row").filter({ hasText: "Fer Carrito" })).toHaveCount(0);
  await db.savedCart.update({ where: { id: no.id }, data: { dismissedAt: new Date() } });
});

test("registro en línea: avisa en el POS, se confirma ahí y al cliente le llega su tarjeta", async ({ page }) => {
  const signup = (last: string, name: string, optIn: boolean) =>
    db.customer.create({
      data: {
        name: `${name} ${STAMP}`,
        phone: phone(last),
        source: "WEB",
        whatsappOptInAt: optIn ? new Date() : null,
        loyaltyCard: { create: {} },
        discountCodes: { create: { code: `BIENVENIDA-${last}${STAMP}`, type: "MONTO_FIJO", value: 20, isActive: false, awaitsFirstSale: true } },
      },
    });
  // Sin permiso de WhatsApp ya estaba antes de abrir el POS: cuenta en la
  // barra, pero no salta aviso.
  const quiet = await signup("6262", "Sin Permiso", false);
  await loginPin(page, PIN.luis);
  const chip = page.getByTestId("registros-barra");
  await expect(chip).toBeVisible();
  const before = Number((await chip.getAttribute("aria-label"))!.split(" ")[0]);

  const fresh = await signup("6161", "Recién Registrada", true);
  await expect(page.getByText("Se registró un cliente en línea. Confirma su teléfono.")).toBeVisible({ timeout: 25_000 });
  await expect(chip).toHaveAttribute("aria-label", `${before + 1} clientes por confirmar`);

  await chip.click();
  const dialog = page.getByRole("dialog", { name: "Clientes por confirmar" });
  const row = dialog.getByTestId("registro-por-confirmar").filter({ hasText: fresh.name });
  await expect(row.getByRole("link", { name: "Escribirle por WhatsApp" })).toHaveAttribute("href", new RegExp(`^https://wa\\.me/52${phone("6161")}\\?text=`));
  expect(sentTo(phone("6161"), "tarjeta_lealtad")).toHaveLength(0);
  await row.getByRole("button", { name: "Confirmar teléfono" }).click();
  await expect(row.getByText("Teléfono confirmado.")).toBeVisible();
  await expect(row.getByText("Tarjeta enviada por WhatsApp")).toBeVisible();
  expect(sentTo(phone("6161"), "tarjeta_lealtad")).toHaveLength(1);
  expect((await db.customer.findUniqueOrThrow({ where: { id: fresh.id } })).webConfirmedAt).not.toBeNull();
  expect(await db.discountCode.findFirstOrThrow({ where: { customerId: fresh.id } })).toMatchObject({ isActive: true, awaitsFirstSale: false });

  // Quien no aceptó avisos no recibe nada solo: se le manda con el botón.
  const other = dialog.getByTestId("registro-por-confirmar").filter({ hasText: quiet.name });
  await other.getByRole("button", { name: "Confirmar teléfono" }).click();
  await expect(other.getByRole("button", { name: "Enviar tarjeta por WhatsApp" })).toBeVisible();
  expect(sentTo(phone("6262"), "tarjeta_lealtad")).toHaveLength(0);
});

test("desconectado, todo vuelve a los links manuales", async ({ page }) => {
  await db.whatsAppConfig.update({ where: { branchId: BRANCH }, data: { enabled: false } });
  await loginAdmin(page);
  await page.goto("/configuracion/whatsapp");
  await expect(page.getByText("Sin conectar")).toBeVisible();
  const before = sent.length;
  const customer = await db.customer.findFirstOrThrow({ where: { phone: phone("4444") } });
  await page.goto(`/clientes/${customer.id}`);
  await expect(page.getByRole("link", { name: "Enviar tarjeta por WhatsApp" })).toHaveAttribute("href", /^https:\/\/wa\.me\//);
  expect(sent.length).toBe(before);
});
