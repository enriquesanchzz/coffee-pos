import { expect, test } from "@playwright/test";
import { db } from "./helpers";
import { PUBLIC_PORT } from "../playwright.config";

// Puerta pública de server.js (PUBLIC_PORT): lo único que ve internet a
// través del túnel de Cloudflare. Solo la tarjeta de lealtad y sus
// archivos; el POS, la administración, las APIs y cualquier POST, 404.
const PUBLIC = `http://127.0.0.1:${PUBLIC_PORT}`;

test.describe("puerta pública", () => {
  test("solo deja ver la tarjeta de lealtad", async ({ page, request }) => {
    const card = await db.loyaltyCard.findFirstOrThrow({ where: { code: { not: null } } });

    // La tarjeta carga completa (HTML + JS/CSS de /_next/static) sin errores.
    const failed: string[] = [];
    page.on("response", (r) => {
      if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`);
    });
    await page.goto(`${PUBLIC}/lealtad/${card.code}`);
    await expect(page.locator("svg").first()).toBeVisible();
    await expect(page.getByRole("heading").first()).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(failed).toEqual([]);

    // Todo lo demás, cerrado.
    // La portada lleva al registro.
    const home = await request.get(`${PUBLIC}/`, { maxRedirects: 0 });
    expect(home.status()).toBe(302);
    expect(home.headers()["location"]).toBe("/registro");

    for (const path of [
      "/pos",
      "/administracion",
      "/clientes",
      "/ventas/exportar",
      "/api/health",
      "/login",
      `/lealtad/${card.code}/../../pos`,
      `/lealtad/%2e%2e/pos`,
    ]) {
      const res = await request.get(`${PUBLIC}${path}`, { maxRedirects: 0 });
      expect(res.status(), path).toBe(404);
    }
    const post = await request.post(`${PUBLIC}/lealtad/${card.code}`, { data: {} });
    expect(post.status()).toBe(404);
    // Solo /api/registro acepta POST, y nunca una Server Action (que se
    // elige por el header Next-Action, no por la ruta).
    expect((await request.post(`${PUBLIC}/registro`, { data: {} })).status()).toBe(404);
    expect(
      (await request.post(`${PUBLIC}/api/registro`, { data: {}, headers: { "next-action": "abc123" } })).status()
    ).toBe(404);
    expect((await request.post(`${PUBLIC}/api/registro`, { form: { a: "1" } })).status()).toBe(404);
    expect((await request.post(`${PUBLIC}/api/registro`, { data: {} })).status()).toBe(400);

    // La red del café sigue igual por el puerto normal.
    const lan = await request.get("/api/health");
    expect(lan.status()).toBe(200);
  });
});

test.describe("puerta pública: ajustes privados", () => {
  test("no manda wifi, RFC ni ajustes de seguridad a internet", async ({ request }) => {
    const branch = await db.branch.findFirstOrThrow();
    const before = { wifiPassword: branch.wifiPassword, rfc: branch.rfc };
    await db.branch.update({ where: { id: branch.id }, data: { wifiPassword: "WIFI-SECRETO-E2E", rfc: "XEXX010101000" } });
    try {
      const card = await db.loyaltyCard.findFirstOrThrow({ where: { code: { not: null } } });
      for (const path of [`/lealtad/${card.code}`, "/lealtad/no-existe-e2e"]) {
        const html = await (await request.get(`${PUBLIC}${path}`)).text();
        expect(html, path).not.toContain("WIFI-SECRETO-E2E");
        expect(html, path).not.toContain("XEXX010101000");
      }
      // En la red del café los ajustes siguen completos (el ticket los usa).
      const lan = await (await request.get(`/lealtad/${card.code}`)).text();
      expect(lan).toContain("WIFI-SECRETO-E2E");
      // Y nadie puede hacerse pasar por la puerta pública desde la red local.
      const spoof = await (await request.get(`/lealtad/${card.code}`, { headers: { "x-puerta-publica": "1" } })).text();
      expect(spoof).toContain("WIFI-SECRETO-E2E");
    } finally {
      await db.branch.update({ where: { id: branch.id }, data: before });
    }
  });
});
