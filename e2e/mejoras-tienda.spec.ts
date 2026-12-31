import { expect, test } from "@playwright/test";
import { db, loginAdmin, openFold } from "./helpers";
import { PUBLIC_PORT } from "../playwright.config";

// Mejoras tras comparar con otra tienda (29/12/2026): página por categoría,
// confianza en la ficha, marca y redes sociales.
const PUBLIC = `http://127.0.0.1:${PUBLIC_PORT}`;
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const CATEGORY = `Pelotas E2E ${STAMP}`;
const SUB = `De goma ${STAMP}`;
const BRAND = `Kongo ${STAMP}`;
const A = `Pelota con marca ${STAMP}`;
const B = `Pelota sin marca ${STAMP}`;
const BRANCH = "branch-principal";
const ids: Record<string, string> = {};
let original: Record<string, unknown>;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const b = await db.branch.findUniqueOrThrow({ where: { id: BRANCH } });
  original = {
    onlineStoreEnabled: b.onlineStoreEnabled,
    storeLaunchAt: b.storeLaunchAt,
    whatsappPhone: b.whatsappPhone,
    storeReturnDays: b.storeReturnDays,
    publicInstagram: b.publicInstagram,
    publicFacebook: b.publicFacebook,
    publicTiktok: b.publicTiktok,
  };
  await db.branch.update({
    where: { id: BRANCH },
    data: { onlineStoreEnabled: true, storeLaunchAt: null, whatsappPhone: "3331112222", storeReturnDays: 10 },
  });
  const root = await db.productCategory.create({ data: { name: CATEGORY, businessUnit: "PET_SHOP" } });
  const sub = await db.productCategory.create({ data: { name: SUB, businessUnit: "PET_SHOP", parentId: root.id } });
  const stockCategory = await db.ingredientCategory.upsert({ where: { name: "Pet Shop" }, update: {}, create: { name: "Pet Shop" } });
  for (const [name, categoryId, brand, price] of [
    [A, sub.id, BRAND, 90],
    [B, root.id, null, 60],
  ] as const) {
    const item = await db.ingredient.create({
      data: { name: `${name} — Única`, categoryId: stockCategory.id, kind: "ATOMICO", baseUnit: "PIEZA", purchaseUnit: "PIEZA" },
    });
    await db.inventoryStock.create({ data: { ingredientId: item.id, stockLocationId: "stock-branch-principal", quantity: 5 } });
    const product = await db.product.create({
      data: {
        name,
        brand,
        categoryId,
        type: "REVENTA_DIRECTA",
        isPerishable: false,
        variants: { create: [{ name: "Única", price, stockItemId: item.id }] },
        branchProducts: { create: { branchId: BRANCH } },
      },
    });
    ids[name] = product.id;
  }
});

test.afterAll(async () => {
  await db.product.updateMany({ where: { id: { in: Object.values(ids) } }, data: { isActive: false } });
  await db.branch.update({ where: { id: BRANCH }, data: original });
});

const url = (params: Record<string, string>) => `${PUBLIC}/tienda?${new URLSearchParams(params)}`;

test("cada categoría tiene su título, su descripción y su lugar en el sitemap", async ({ page, request }) => {
  await page.goto(url({ categoria: CATEGORY }));
  await expect(page).toHaveTitle(new RegExp(`^${CATEGORY} · `));
  await expect(page.getByRole("heading", { level: 1, name: CATEGORY })).toBeVisible();
  await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /desde \$60\.00/);

  await page.goto(url({ categoria: CATEGORY, sub: SUB }));
  await expect(page).toHaveTitle(new RegExp(`^${SUB} · ${CATEGORY} · `));
  await expect(page.getByRole("heading", { level: 1, name: SUB })).toBeVisible();

  const xml = await (await request.get(`${PUBLIC}/sitemap.xml`)).text();
  expect(xml).toContain(`/tienda?${new URLSearchParams({ categoria: CATEGORY })}</loc>`);
  expect(xml).toContain(`&amp;sub=`);
  expect(xml).not.toMatch(/&(?!amp;)/);
});

test("filtro por marca, con link que se puede compartir, y búsqueda por marca", async ({ page }) => {
  await page.goto(url({ categoria: CATEGORY }));
  await page.getByRole("button", { name: "Filtrar y ordenar" }).click();
  await page.getByRole("group", { name: "Marca" }).getByRole("button", { name: BRAND }).click();
  await expect(page.getByRole("link", { name: new RegExp(A) }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: new RegExp(B) })).toHaveCount(0);
  await expect(page).toHaveURL(/marca=/);
  await page.reload();
  await expect(page.getByRole("link", { name: new RegExp(A) }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: new RegExp(B) })).toHaveCount(0);

  await page.goto(`${PUBLIC}/tienda`);
  await page.getByRole("searchbox", { name: "Buscar productos" }).fill(BRAND);
  await expect(page.getByText("1 producto", { exact: true })).toBeVisible();
});

test("la ficha dice la marca, los cambios y deja preguntar por WhatsApp", async ({ page }) => {
  await page.goto(`${PUBLIC}/tienda/producto/${ids[A]}`);
  await openFold(page, "Más detalles");
  await expect(page.getByRole("region", { name: "Ficha del producto" })).toContainText(BRAND);
  const trust = page.getByTestId("ficha-confianza");
  await expect(trust).toContainText("Cambios dentro de 10 días");
  await openFold(page, "Cambios");
  await expect(trust.getByRole("link", { name: "Ver términos y cambios" })).toHaveAttribute("href", "/terminos");
  const href = await page.getByRole("link", { name: "Pregunta por este producto" }).getAttribute("href");
  expect(href).toContain("https://wa.me/523331112222?text=");
  expect(decodeURIComponent(href!)).toContain(A);
  expect(await page.locator('script[type="application/ld+json"]').first().textContent()).toContain(`"brand":{"@type":"Brand","name":"${BRAND}"}`);
});

test("redes desde Configuración: salen en el pie y rechazan links de otro sitio", async ({ page }) => {
  await loginAdmin(page);
  await page.goto("/configuracion/sitio-web");
  const save = page.getByRole("button", { name: "Guardar" }).first();
  await page.fill("#site-publicInstagram", "https://otro-sitio.com/pata");
  await save.click();
  await expect(page.getByText("Revisa Instagram")).toBeVisible();
  await page.fill("#site-publicInstagram", "@patadeperro");
  await save.click();
  await expect
    .poll(async () => (await db.branch.findUniqueOrThrow({ where: { id: BRANCH } })).publicInstagram)
    .toBe("https://instagram.com/patadeperro");
  await page.goto(`${PUBLIC}/tienda`);
  const social = page.locator("footer").getByRole("list", { name: "Redes sociales" });
  await expect(social.getByRole("link")).toHaveCount(1);
  await expect(social.getByRole("link", { name: "Instagram" })).toHaveAttribute("href", "https://instagram.com/patadeperro");
});

test("la marca se captura en Productos y usa la escritura que ya existe", async ({ page }) => {
  await loginAdmin(page);
  await page.goto(`/productos?producto=${ids[B]}`);
  const input = page.getByLabel("Marca (opcional)");
  await input.fill(BRAND.toUpperCase());
  await page.getByRole("button", { name: "Guardar tienda en línea" }).click();
  await expect.poll(async () => (await db.product.findUniqueOrThrow({ where: { id: ids[B] } })).brand).toBe(BRAND);
});
