import { devices, expect, test } from "@playwright/test";
import { db } from "./helpers";
import { PUBLIC_PORT } from "../playwright.config";

// Tarjeta de lealtad "instalable" (pantalla de inicio): manifiesto por
// tarjeta, ícono y service worker, todo por la puerta pública.
const PUBLIC = `http://127.0.0.1:${PUBLIC_PORT}`;

test.describe("tarjeta en la pantalla de inicio", () => {
  test("manifiesto, ícono y service worker por la puerta pública", async ({ request }) => {
    const card = await db.loyaltyCard.findFirstOrThrow({ where: { code: { not: null } } });

    const manifestRes = await request.get(`${PUBLIC}/lealtad/${card.code}/manifest.webmanifest`);
    expect(manifestRes.status()).toBe(200);
    expect(manifestRes.headers()["content-type"]).toContain("application/manifest+json");
    const manifest = await manifestRes.json();
    expect(manifest.start_url).toBe(`/lealtad/${card.code}`);
    expect(manifest.scope).toBe(`/lealtad/${card.code}`);
    expect(manifest.display).toBe("standalone");
    expect(manifest.icons.map((i: { sizes: string }) => i.sizes)).toContain("512x512");
    // Solo marca: nada de Configuración ni datos del cliente.
    const raw = JSON.stringify(manifest);
    expect(Object.keys(manifest).sort()).toEqual(
      [
        "background_color",
        "description",
        "display",
        "icons",
        "id",
        "lang",
        "name",
        "orientation",
        "scope",
        "short_name",
        "start_url",
        "theme_color",
      ].sort(),
    );
    expect(raw).not.toContain("wifi");

    const missing = await request.get(`${PUBLIC}/lealtad/no-existe-e2e/manifest.webmanifest`);
    expect(missing.status()).toBe(404);

    for (const size of [180, 192, 512]) {
      const icon = await request.get(`${PUBLIC}/lealtad/icono/${size}`);
      expect(icon.status()).toBe(200);
      expect(icon.headers()["content-type"]).toBe("image/png");
      const png = await icon.body();
      // Ancho y alto del PNG (cabecera IHDR).
      expect(png.readUInt32BE(16)).toBe(size);
      expect(png.readUInt32BE(20)).toBe(size);
    }
    expect((await request.get(`${PUBLIC}/lealtad/icono/64`)).status()).toBe(404);

    const sw = await request.get(`${PUBLIC}/lealtad/sw.js`);
    expect(sw.status()).toBe(200);
    expect(sw.headers()["content-type"]).toContain("javascript");
  });

  test("la página enlaza el manifiesto y registra el service worker", async ({ page }) => {
    const card = await db.loyaltyCard.findFirstOrThrow({ where: { code: { not: null } } });
    await page.goto(`${PUBLIC}/lealtad/${card.code}`);
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
      "href",
      `/lealtad/${card.code}/manifest.webmanifest`,
    );
    await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute("href", "/lealtad/icono/180");
    await expect
      .poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistration("/lealtad/"))?.scope ?? null))
      .toBe(`${PUBLIC}/lealtad/`);
    // En computadora no hay aviso de instalar.
    await expect(page.getByTestId("instalar-tarjeta")).toHaveCount(0);
  });

  test.describe("en iPhone", () => {
    test.use({ userAgent: devices["iPhone 13"].userAgent, viewport: devices["iPhone 13"].viewport, hasTouch: true, isMobile: true });

    test("explica cómo agregarla y se puede ocultar", async ({ page }) => {
      const card = await db.loyaltyCard.findFirstOrThrow({ where: { code: { not: null } } });
      await page.goto(`${PUBLIC}/lealtad/${card.code}`);
      const hint = page.getByTestId("instalar-tarjeta");
      await expect(hint).toContainText("Agregar a pantalla de inicio");
      await expect(hint).toContainText("Compartir");
      await hint.getByRole("button", { name: "Ahora no" }).click();
      await expect(hint).toHaveCount(0);
      await page.reload();
      await expect(page.getByTestId("instalar-tarjeta")).toHaveCount(0);
      // Recién registrado se vuelve a mostrar.
      await page.goto(`${PUBLIC}/lealtad/${card.code}?nuevo=1`);
      await expect(page.getByTestId("instalar-tarjeta")).toBeVisible();
    });
  });

  test.describe("en Android", () => {
    test.use({ userAgent: devices["Pixel 7"].userAgent, viewport: devices["Pixel 7"].viewport, hasTouch: true, isMobile: true });

    test("muestra las instrucciones del menú", async ({ page }) => {
      const card = await db.loyaltyCard.findFirstOrThrow({ where: { code: { not: null } } });
      await page.goto(`${PUBLIC}/lealtad/${card.code}`);
      await expect(page.getByTestId("instalar-tarjeta")).toContainText(/pantalla de inicio/);
    });
  });
});
