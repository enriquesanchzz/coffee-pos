import { expect, test } from "@playwright/test";
import { db, loginAdmin, loginPin, PIN } from "./helpers";
import { PUBLIC_PORT } from "../playwright.config";

// Registro en línea (patadeperro.club/registro) por la puerta pública:
// alta con mascota, cupón inactivo hasta confirmar en caja, teléfono
// repetido sin revelar datos y registro cerrado desde Administración.
const PUBLIC = `http://127.0.0.1:${PUBLIC_PORT}`;
const RUN = String(Date.now() % 100000000).padStart(8, "0");
const PHONE = `33${RUN}`;
const NAME = `Web Tutor ${RUN}`;

test.describe.configure({ mode: "serial" });

test.describe("registro en línea", () => {
  test("se registra con su mascota y ve su tarjeta con el cupón por activar", async ({ page }) => {
    await page.goto(`${PUBLIC}/`);
    await expect(page).toHaveURL(/\/registro$/);
    await expect(page.getByRole("heading", { name: "Crea tu tarjeta de lealtad" })).toBeVisible();

    await page.getByLabel("Tu nombre").fill(NAME);
    await page.getByLabel("Teléfono (WhatsApp)").fill(`${PHONE.slice(0, 2)} ${PHONE.slice(2, 6)} ${PHONE.slice(6)}`);
    await page.getByLabel("Crea una contraseña").fill("firulais-2026");
    await page.getByRole("button", { name: "+ Agregar mascota" }).click();
    await page.getByLabel("Nombre", { exact: true }).fill("Firulais");
    await page.getByRole("button", { name: "Gato" }).click();
    await page.getByLabel("Alergias (opcional)").fill("Pollo, lácteos");
    await page.getByLabel(/recibir por WhatsApp/).check();

    const submit = page.getByRole("button", { name: "Crear mi tarjeta" });
    await expect(submit).toBeDisabled();
    await page.getByLabel(/acepto el/).check();
    await submit.click();

    await page.waitForURL(/\/lealtad\/[a-z0-9]+\?nuevo=1$/);
    await expect(page.getByText("¡Listo, ya tienes tu tarjeta!")).toBeVisible();
    await expect(page.getByText(/Cupón de bienvenida: \d+%/)).toBeVisible();
    await expect(page.getByText("Pata de Perro").first()).toBeVisible();

    const customer = await db.customer.findUniqueOrThrow({
      where: { phone: PHONE },
      include: { pets: true, discountCodes: true },
    });
    expect(customer.source).toBe("WEB");
    expect(customer.webConfirmedAt).toBeNull();
    expect(customer.whatsappOptInAt).not.toBeNull();
    expect(customer.privacyAcceptedAt).not.toBeNull();
    expect(customer.pets).toHaveLength(1);
    expect(customer.pets[0]).toMatchObject({ name: "Firulais", species: "GATO", allergies: ["pollo", "lácteos"] });
    expect(customer.discountCodes).toHaveLength(1);
    expect(customer.discountCodes[0].isActive).toBe(false);
    expect(customer.passwordHash).toMatch(/^[0-9a-f]+:[0-9a-f]+$/);
    // Queda con su sesión de la cuenta abierta.
    await page.goto(`${PUBLIC}/cuenta`);
    await expect(page.getByRole("heading", { name: `Hola, ${NAME.split(" ")[0]}` })).toBeVisible();
  });

  test("teléfono repetido: aviso sin decir de quién es", async ({ page }) => {
    await page.goto(`${PUBLIC}/registro`);
    await page.getByLabel("Tu nombre").fill("Otra Persona");
    await page.getByLabel("Teléfono (WhatsApp)").fill(PHONE);
    await page.getByLabel("Crea una contraseña").fill("otra-persona-1");
    await page.getByLabel(/acepto el/).check();
    await page.getByRole("button", { name: "Crear mi tarjeta" }).click();
    await expect(page.locator("main").getByRole("alert")).toContainText("Ese teléfono ya tiene tarjeta");
    await expect(page.locator("body")).not.toContainText(NAME);
    expect(await db.customer.count({ where: { name: "Otra Persona" } })).toBe(0);
  });

  test("en caja se confirma el teléfono y se activa el cupón", async ({ page }) => {
    await loginPin(page, PIN.luis);
    const combobox = page.locator("#customer");
    await combobox.fill(PHONE.slice(2));
    await page.getByRole("option", { name: new RegExp(`^${NAME} ·`) }).click();
    await expect(page.getByText("Se registró en línea.")).toBeVisible();
    await expect(page.getByText(PHONE.slice(-4), { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Confirmar teléfono" }).click();
    await expect(page.getByText("su cupón de bienvenida ya está activo")).toBeVisible();
    await expect(page.getByText("Se registró en línea.")).toHaveCount(0);

    const customer = await db.customer.findUniqueOrThrow({ where: { phone: PHONE }, include: { discountCodes: true, loyaltyCard: true } });
    expect(customer.webConfirmedAt).not.toBeNull();
    expect(customer.discountCodes[0].isActive).toBe(true);

    // La tarjeta ya muestra el cupón activo, con su código.
    await page.goto(`${PUBLIC}/lealtad/${customer.loyaltyCard!.code}`);
    await expect(page.getByText(customer.discountCodes[0].code)).toBeVisible();
    await expect(page.getByText(/Se activa en tu primera visita/)).toHaveCount(0);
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
      expect(html).toContain("Por ahora el registro es en tienda");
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
    // El registro en línea manda a pedir la tarjeta en caja si el teléfono ya existía.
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
