import { expect, test } from "@playwright/test";
import { confirmPhone, db, fillSignup, loginAdmin, loginPin, PIN } from "./helpers";
import { PUBLIC_PORT } from "../playwright.config";

// Registro en línea (patadeperro.club/registro) por la puerta pública:
// alta por pasos, mascota después del alta, cupón inactivo hasta que caja confirma su teléfono, teléfono
// repetido sin revelar datos y registro cerrado desde Administración.
const PUBLIC = `http://127.0.0.1:${PUBLIC_PORT}`;
const RUN = String(Date.now() % 100000000).padStart(8, "0");
const PHONE = `33${RUN}`;
const NAME = `Web Tutor ${RUN}`;

test.describe.configure({ mode: "serial" });

test.describe("registro en línea", () => {
  test("cabe en el celular: nombre y botón sin desplazarse", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${PUBLIC}/registro`);
    await expect(page.getByLabel("¿Cómo te llamas?")).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("button", { name: "Quiero mi tarjeta" })).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });

  test("se registra, agrega su mascota y ve su tarjeta con el cupón por activar", async ({ page }) => {
    await page.goto(`${PUBLIC}/`);
    await expect(page).toHaveURL(/\/registro$/);
    // Sin fecha de apertura no hay fecha ni cuenta regresiva.
    await expect(page.getByText(/Abrimos en línea/)).toHaveCount(0);
    await expect(page.getByTestId("regalo-bienvenida")).toContainText("Se activa al confirmar tu teléfono");

    await fillSignup(page, {
      name: NAME,
      phone: `${PHONE.slice(0, 2)} ${PHONE.slice(2, 6)} ${PHONE.slice(6)}`,
      password: "firulais-2026",
    });
    await page.getByLabel("Quiero promociones por WhatsApp").check();
    await page.getByRole("button", { name: "Obtener mi tarjeta" }).click();

    // La cuenta ya existe antes de la mascota.
    await expect(page.getByRole("heading", { name: "¡Es tuya, Web!" })).toBeVisible();
    const customer = await db.customer.findUniqueOrThrow({
      where: { phone: PHONE },
      include: { pets: true, discountCodes: true, loyaltyCard: true },
    });
    expect(customer.source).toBe("WEB");
    expect(customer.webConfirmedAt).toBeNull();
    expect(customer.whatsappOptInAt).not.toBeNull();
    expect(customer.privacyAcceptedAt).not.toBeNull();
    expect(customer.pets).toHaveLength(0);
    expect(customer.discountCodes).toHaveLength(1);
    expect(customer.discountCodes[0].isActive).toBe(false);
    expect(customer.passwordHash).toMatch(/^[0-9a-f]+:[0-9a-f]+$/);
    // "Mi tarjeta" ya la encuentra en este celular.
    expect(await page.evaluate(() => localStorage.getItem("pata-de-perro-tarjeta"))).toBe(customer.loyaltyCard!.code);

    // Si la ruta falla se puede reintentar.
    await page.route("**/api/cuenta/mascotas", (route) => route.fulfill({ status: 404, body: "No encontrada" }), { times: 1 });
    await page.getByRole("button", { name: "Gato" }).click();
    await page.getByLabel("Se llama").fill("Firulais");
    await page.getByLabel("Cumple años el").fill("2020-05-01");
    await page.getByRole("button", { name: "Agregar a mi tarjeta" }).click();
    await expect(page.locator("main").getByRole("alert")).toHaveText("No se pudo guardar tu mascota. Intenta de nuevo.");
    await page.getByRole("button", { name: "Agregar a mi tarjeta" }).click();

    await expect(page.getByRole("heading", { name: "¡Todo listo, Web!" })).toBeVisible();
    await expect(page.getByTestId("tarjeta-registro")).toContainText("y Firulais");
    await expect(page.getByTestId("regalo-bienvenida")).toBeVisible();
    const pets = await db.pet.findMany({ where: { customerId: customer.id } });
    expect(pets).toHaveLength(1);
    expect(pets[0]).toMatchObject({ name: "Firulais", species: "GATO" });
    expect(pets[0].birthDate?.toISOString().slice(0, 10)).toBe("2020-05-01");
    expect(pets[0].birthDateSetAt).not.toBeNull();

    await page.getByRole("link", { name: "Ver mi tarjeta" }).click();
    await page.waitForURL(/\/lealtad\/[a-z0-9]+\?nuevo=1$/);
    await expect(page.getByTestId("bienvenida-pendiente")).toContainText(/\d+%\s*Regalo de bienvenida/);
    await expect(page.getByTestId("bienvenida-pendiente")).toContainText("Se activa cuando confirmemos tu teléfono.");

    // Al regresar, con su saldo real y su mascota.
    await db.loyaltyBalance.createMany({
      data: (["CAFE", "PET_SHOP", "GLOBAL"] as const).map((program) => ({ customerId: customer.id, program, points: 37, lifetimePoints: 37 })),
    });
    await page.goto(`${PUBLIC}/registro`);
    await expect(page.getByRole("heading", { name: "Hola de nuevo, Web" })).toBeVisible();
    await expect(page.getByTestId("tarjeta-registro")).toContainText("37");
    await expect(page.getByTestId("tarjeta-registro")).toContainText("y Firulais");
    // Queda con su sesión de la cuenta abierta.
    await page.goto(`${PUBLIC}/cuenta`);
    await expect(page.getByRole("heading", { name: `Hola, ${NAME.split(" ")[0]}` })).toBeVisible();
  });

  test("cerrar la página en el paso de la mascota no pierde la cuenta", async ({ page, browser }) => {
    const phone = `32${RUN}`;
    await page.goto(`${PUBLIC}/registro`);
    await fillSignup(page, { name: `Cierra ${RUN}`, phone, password: "firulais-2026" });
    await page.getByRole("button", { name: "Obtener mi tarjeta" }).click();
    await expect(page.getByLabel("Se llama")).toBeVisible();
    await page.close();
    const other = await (await browser.newContext()).newPage();
    await other.goto(`${PUBLIC}/cuenta/entrar`);
    await other.getByLabel("Tu WhatsApp").fill(phone);
    await other.getByLabel("Contraseña", { exact: true }).fill("firulais-2026");
    await other.getByRole("button", { name: "Entrar" }).click();
    await other.waitForURL(/\/cuenta$/);
    await other.context().close();
  });

  test("mascotas después del alta: solo la sesión decide el dueño y máximo 5", async ({ page, playwright }) => {
    const url = `${PUBLIC}/api/cuenta/mascotas`;
    const pet = { name: "Luna", species: "PERRO", birthDate: "2021-02-03" };
    const anonymous = await playwright.request.newContext();
    expect((await anonymous.post(url, { data: pet })).status()).toBe(401);
    // La puerta pública solo deja pasar JSON por POST.
    expect((await anonymous.get(url)).status()).toBe(404);
    expect((await anonymous.post(url, { form: { name: "Luna" } })).status()).toBe(404);
    await anonymous.dispose();

    const other = await db.customer.findUniqueOrThrow({ where: { phone: `32${RUN}` } });
    const me = await db.customer.findUniqueOrThrow({ where: { phone: PHONE } });
    expect((await page.request.post(`${PUBLIC}/api/cuenta/entrar`, { data: { phone: PHONE, password: "firulais-2026" } })).status()).toBe(200);

    // El cliente del cuerpo se ignora.
    expect((await page.request.post(url, { data: { ...pet, customerId: other.id } })).status()).toBe(200);
    expect(await db.pet.count({ where: { customerId: other.id } })).toBe(0);
    expect(await db.pet.count({ where: { customerId: me.id } })).toBe(2);

    for (const bad of [
      { ...pet, name: " " },
      { ...pet, name: "x".repeat(61) },
      { ...pet, species: "PEZ" },
      { ...pet, birthDate: "2021-02-31" },
      { ...pet, birthDate: "2099-01-01" },
    ]) {
      expect((await page.request.post(url, { data: bad })).status(), JSON.stringify(bad)).toBe(400);
    }

    // Tres lugares libres y cinco envíos a la vez: entran tres.
    const results = await Promise.all([1, 2, 3, 4, 5].map((n) => page.request.post(url, { data: { ...pet, name: `Luna ${n}` } })));
    expect(results.filter((r) => r.status() === 200)).toHaveLength(3);
    expect(await db.pet.count({ where: { customerId: me.id } })).toBe(5);
    await page.goto(`${PUBLIC}/registro`);
    await expect(page.getByRole("heading", { name: "Hola de nuevo, Web" })).toBeVisible();
    await expect(page.getByRole("button", { name: /mascota/ })).toHaveCount(0);
  });

  test("teléfono repetido: aviso sin decir de quién es", async ({ page }) => {
    await page.goto(`${PUBLIC}/registro`);
    await fillSignup(page, { name: "Otra Persona", phone: PHONE, password: "otra-persona-1" });
    await page.getByRole("button", { name: "Obtener mi tarjeta" }).click();
    const alert = page.locator("main").getByRole("alert");
    await expect(alert).toHaveText("Ese teléfono ya tiene tarjeta. Entra a tu cuenta o escríbenos por WhatsApp.");
    await expect(alert.getByRole("link", { name: "Entra a tu cuenta" })).toHaveAttribute("href", "/cuenta/entrar");
    await expect(page.locator("body")).not.toContainText(NAME);
    expect(await db.customer.count({ where: { name: "Otra Persona" } })).toBe(0);
  });

  test("premios y porcentajes salen de la configuración", async ({ page }) => {
    const branch = await db.branch.findFirstOrThrow();
    const before = {
      loyaltyMode: branch.loyaltyMode,
      publicBusinessUnits: branch.publicBusinessUnits,
      welcomeCouponPercent: branch.welcomeCouponPercent,
    };
    const tiers = await db.loyaltyTier.findMany({ where: { program: "PET_SHOP" } });
    await db.branch.update({
      where: { id: branch.id },
      data: { loyaltyMode: "SEPARADO", publicBusinessUnits: ["PET_SHOP"], welcomeCouponPercent: 0 },
    });
    const top = await db.loyaltyTier.create({
      data: { program: "PET_SHOP", name: `Alto ${RUN}`, pointsRequired: 90001, rewardType: "CUPON_PORCENTAJE", rewardPercent: 77 },
    });
    const gift = await db.loyaltyTier.create({
      data: { program: "PET_SHOP", name: `Regalo ${RUN}`, pointsRequired: 90000, rewardType: "NINGUNA", benefits: "$345 de regalo" },
    });
    try {
      // La tarjeta anuncia exactamente los mismos premios que el registro.
      const { code } = await db.loyaltyCard.findFirstOrThrow({ where: { customer: { phone: PHONE } } });
      const rewards = () => page.getByRole("listitem").filter({ hasText: /Con \d+ puntos?$/ }).allTextContents();
      await page.goto(`${PUBLIC}/lealtad/${code}`);
      const onCard = await rewards();
      await page.goto(`${PUBLIC}/registro`);
      expect(onCard.length).toBeGreaterThanOrEqual(2);
      expect(await rewards()).toEqual(onCard);
      await expect(page.getByText("Obtén gratis tu tarjeta y gana hasta 77% de descuento.")).toBeVisible();
      await expect(page.getByRole("listitem").filter({ hasText: "Con 90001 puntos" })).toHaveText("77%de descuentoCon 90001 puntos");
      await expect(page.getByRole("listitem").filter({ hasText: "Con 90000 puntos" })).toHaveText("$345de regaloCon 90000 puntos");
      await expect(page.getByText("Usa tus descuentos al pagar.")).toBeVisible();
      await expect(page.getByTestId("regalo-bienvenida")).toHaveCount(0);
      // Sin porcentajes, el texto no los promete.
      await db.loyaltyTier.updateMany({ where: { program: "PET_SHOP" }, data: { rewardType: "NINGUNA" } });
      await page.reload();
      await expect(page.getByText("Obtén gratis tu tarjeta.", { exact: true })).toBeVisible();
      await expect(page.getByText("Usa tus descuentos al pagar.")).toHaveCount(0);
    } finally {
      await db.loyaltyTier.deleteMany({ where: { id: { in: [top.id, gift.id] } } });
      for (const t of tiers) await db.loyaltyTier.update({ where: { id: t.id }, data: { rewardType: t.rewardType } });
      await db.branch.update({ where: { id: branch.id }, data: before });
    }
  });

  test("en caja se confirma el teléfono y eso activa su cupón de bienvenida", async ({ page }) => {
    await loginPin(page, PIN.luis);
    const combobox = page.locator("#customer");
    await combobox.fill(PHONE.slice(2));
    await page.getByRole("option", { name: new RegExp(`^${NAME} ·`) }).click();
    await expect(page.getByText("Se registró en línea.")).toBeVisible();
    // Otro número no lo confirma; el suyo sí, sin otro toque.
    const signup = page.getByTestId("registro-web");
    await confirmPhone(signup, "3300000000");
    await expect(signup.getByRole("alert")).toContainText("Ese celular no coincide");
    await signup.getByRole("textbox").fill(PHONE);
    await expect(page.getByText("Teléfono confirmado: su cupón de bienvenida ya está activo.")).toBeVisible();
    await expect(page.getByText("Se registró en línea.")).toHaveCount(0);

    const customer = await db.customer.findUniqueOrThrow({ where: { phone: PHONE }, include: { discountCodes: true, loyaltyCard: true } });
    expect(customer.webConfirmedAt).not.toBeNull();
    // Confirmar el teléfono lo valida: el cupón se activa y su vigencia empieza hoy.
    expect(customer.discountCodes[0]).toMatchObject({ isActive: true, awaitsFirstSale: false });
    // El botón de WhatsApp ya lleva el código del cupón.
    const wa = page.getByRole("link", { name: "Enviar tarjeta por WhatsApp" });
    await expect(wa).toHaveAttribute("href", new RegExp(customer.discountCodes[0].code));
    await page.goto(`${PUBLIC}/lealtad/${customer.loyaltyCard!.code}`);
    await expect(page.getByText(customer.discountCodes[0].code)).toBeVisible();
    await expect(page.getByTestId("bienvenida-pendiente")).toHaveCount(0);
  });

  test("las páginas públicas no mandan ajustes privados", async ({ request }) => {
    const branch = await db.branch.findFirstOrThrow();
    const before = { wifiPassword: branch.wifiPassword, rfc: branch.rfc };
    await db.branch.update({ where: { id: branch.id }, data: { wifiPassword: "WIFI-SECRETO-E2E", rfc: "XEXX010101000" } });
    try {
      for (const path of ["/registro", "/privacidad"]) {
        const res = await request.get(`${PUBLIC}${path}`);
        expect(res.status(), path).toBe(200);
        const html = await res.text();
        expect(html, path).not.toContain("WIFI-SECRETO-E2E");
        expect(html, path).not.toContain("XEXX010101000");
      }
    } finally {
      await db.branch.update({ where: { id: branch.id }, data: before });
    }
  });

  test("Administración → Sitio web puede cerrar el registro", async ({ page, request }) => {
    await loginAdmin(page);
    await page.goto("/configuracion/sitio-web");
    const toggle = page.getByLabel(/Registro en línea abierto/);
    await toggle.uncheck();
    // Primera tarjeta (Sitio para clientes); la segunda es la tienda.
    await page.getByRole("button", { name: "Guardar" }).first().click();
    await expect.poll(async () => (await db.branch.findFirstOrThrow()).webSignupEnabled).toBe(false);
    try {
      const html = await (await request.get(`${PUBLIC}/registro`)).text();
      expect(html).toContain("El registro abre pronto.");
      const res = await request.post(`${PUBLIC}/api/registro`, {
        data: { name: "Cerrado", phone: "3300000001", privacyAccepted: true, whatsappOptIn: false },
      });
      expect(res.status()).toBe(400);
      expect((await res.json()).error).toContain("no está disponible");
    } finally {
      await db.branch.updateMany({ data: { webSignupEnabled: true } });
    }
  });
});

test.describe("reenviar tarjeta en caja", () => {
  test("cualquier cliente elegido tiene su link de WhatsApp con la tarjeta", async ({ page }) => {
    // Quien ya tenía tarjeta la pide por WhatsApp y caja se la reenvía.
    const customer = await db.customer.findUniqueOrThrow({ where: { phone: PHONE }, include: { loyaltyCard: true } });
    await loginPin(page, PIN.luis);
    await page.locator("#customer").fill(PHONE.slice(2));
    await page.getByRole("option", { name: new RegExp(`^${NAME} ·`) }).click();
    // En la barra, el cliente es un chip: su tarjeta está en los datos.
    const chip = page.getByTestId("cliente-chip");
    if ((await chip.getAttribute("aria-expanded")) !== "true") await chip.click();
    const link = page.getByRole("link", { name: "Enviar tarjeta por WhatsApp" });
    await expect(link).toBeVisible();
    const href = decodeURIComponent((await link.getAttribute("href")) ?? "");
    expect(href).toContain(`wa.me/52${PHONE}`);
    expect(href).toContain(`/lealtad/${customer.loyaltyCard!.code}`);
    expect(href).toContain("Pata de Perro");
  });

  test("ninguna tarjeta se queda sin código", async () => {
    expect(await db.loyaltyCard.count({ where: { code: null } })).toBe(0);
  });
});
