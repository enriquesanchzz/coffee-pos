import { expect, test } from "@playwright/test";
import { db, loginAdmin, png } from "./helpers";
import { PUBLIC_PORT } from "../playwright.config";

// Administración → Diseño de tienda: banners en carrusel en la portada de la
// tienda, con su orden, link, fechas y segundos por banner.
const PUBLIC = `http://127.0.0.1:${PUBLIC_PORT}`;
const BRANCH = "branch-principal";
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const UNO = `Premios 2x1 ${STAMP}`;
const DOS = `Ropa de invierno ${STAMP}`;

test.describe.configure({ mode: "serial" });

let original: Record<string, unknown> = {};

test.beforeAll(async () => {
  const branch = await db.branch.findUniqueOrThrow({ where: { id: BRANCH } });
  original = {
    onlineStoreEnabled: branch.onlineStoreEnabled,
    storeBannersEnabled: branch.storeBannersEnabled,
    storeBannerSeconds: branch.storeBannerSeconds,
  };
  await db.branch.update({ where: { id: BRANCH }, data: { onlineStoreEnabled: true, storeBannersEnabled: true, storeBannerSeconds: 5 } });
  await db.storeBanner.deleteMany();
});

test.afterAll(async () => {
  await db.storeBanner.deleteMany();
  await db.branch.update({ where: { id: BRANCH }, data: original as never });
});

test("se agregan banners, se ordenan y se ven en carrusel en la tienda", async ({ page }) => {
  await loginAdmin(page);
  await page.goto("/configuracion/diseno-tienda");
  await expect(page.getByRole("heading", { name: "Diseño de tienda" })).toBeVisible();

  for (const [title, link, color] of [
    [UNO, "/tienda?coleccion=premios", [200, 120, 40]],
    [DOS, "", [40, 90, 200]],
  ] as const) {
    await page.getByRole("button", { name: "Agregar banner" }).click();
    const form = page.getByRole("form", { name: "Banner nuevo" });
    await form.locator('input[type="file"]').setInputFiles({ name: "banner.png", mimeType: "image/png", buffer: png(color[0], color[1], color[2]) });
    await expect(form.getByRole("button", { name: "Cambiar foto" })).toBeVisible();
    await form.getByLabel("Qué dice el banner").fill(title);
    if (link) await form.getByLabel("Link al tocarlo (opcional)").fill(link);
    await form.getByRole("button", { name: "Agregar banner" }).click();
    await expect(page.getByRole("listitem", { name: new RegExp(title) })).toContainText("En la tienda");
  }

  // Link que no es de la tienda ni https: se rechaza.
  await page.getByRole("button", { name: `Editar Banner 2: ${DOS}` }).click();
  const edit = page.getByRole("form", { name: "Editar banner" });
  await edit.getByLabel("Link al tocarlo (opcional)").fill("/pos");
  await edit.getByRole("button", { name: "Guardar banner" }).click();
  await expect(edit.getByText(/El link debe ser una página de la tienda/)).toBeVisible();
  await edit.getByRole("button", { name: "Cancelar" }).click();

  // El segundo pasa a ser el primero.
  await page.getByRole("button", { name: `Subir Banner 2: ${DOS}` }).click();
  await expect(page.getByRole("listitem", { name: `Banner 1: ${DOS}` })).toBeVisible();
  const order = await db.storeBanner.findMany({ orderBy: { sortOrder: "asc" } });
  expect(order.map((b) => b.title)).toEqual([DOS, UNO]);

  await page.getByLabel("Segundos por banner").fill("3");
  await page.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect.poll(async () => (await db.branch.findUniqueOrThrow({ where: { id: BRANCH } })).storeBannerSeconds).toBe(3);

  await page.goto(`${PUBLIC}/tienda`);
  const carousel = page.getByRole("region", { name: "Promociones" });
  await expect(carousel).toBeVisible();
  await expect(carousel.getByRole("img", { name: DOS })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Tienda en línea/);
  // Pasa solo al siguiente (3 s).
  await expect(page.getByRole("button", { name: "Ir al banner 2" })).toHaveAttribute("aria-current", "true", { timeout: 8000 });
  // El de la colección es link a la tienda.
  await expect(carousel.getByRole("link", { name: UNO })).toHaveAttribute("href", "/tienda?coleccion=premios");
  // Pausa.
  await page.getByRole("button", { name: "Pausar banners" }).click();
  await expect(page.getByRole("button", { name: "Reanudar banners" })).toBeVisible();
});

test("apagar el carrusel o un banner vencido regresa el encabezado de siempre", async ({ page }) => {
  await db.storeBanner.updateMany({ where: { title: DOS }, data: { endsAt: new Date(Date.now() - 86_400_000) } });
  await page.goto(`${PUBLIC}/tienda`);
  // Solo queda uno: sin puntos ni pausa.
  await expect(page.getByRole("region", { name: "Promociones" }).getByRole("img", { name: UNO })).toBeVisible();
  await expect(page.getByRole("button", { name: "Pausar banners" })).toHaveCount(0);

  await loginAdmin(page);
  await page.goto("/configuracion/diseno-tienda");
  await page.getByLabel("Mostrar los banners en la tienda").uncheck();
  await page.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect.poll(async () => (await db.branch.findUniqueOrThrow({ where: { id: BRANCH } })).storeBannersEnabled).toBe(false);
  await page.goto(`${PUBLIC}/tienda`);
  await expect(page.getByRole("region", { name: "Promociones" })).toHaveCount(0);
  await expect(page.locator("#tienda-titulo")).toBeVisible();
});
