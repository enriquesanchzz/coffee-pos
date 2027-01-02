import { expect, test, type Page } from "@playwright/test";
import { db, loginAdmin, onlyDeliveryZone, addFromProduct, openFold, continueOrder } from "./helpers";
import { PUBLIC_PORT } from "../playwright.config";

// Tienda, Regla 0 y Fase 1 (auditoría 15/12/2026): los datos del negocio
// salen de la configuración (con recoger apagado nada lo menciona), el
// envío se ve en la ficha, el carrito dice cuánto falta para el envío
// gratis y los agotados van al final. En celular (390 × 844).
const PUBLIC = `http://127.0.0.1:${PUBLIC_PORT}`;
const BRANCH = "branch-principal";
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const CATEGORY = `Regla Cero ${STAMP}`;
const NAMES = { featured: `Destacada R0 ${STAMP}`, sold: `Agotada R0 ${STAMP}`, recent: `Reciente R0 ${STAMP}` };
const ids: Record<keyof typeof NAMES, string> = { featured: "", sold: "", recent: "" };

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
test.describe.configure({ mode: "serial" });

const FIELDS = [
  "onlineStoreEnabled",
  "storePickupEnabled",
  "storeDeliveryEnabled",
  "storePaymentMethods",
  "storeReturnDays",
  "address",
  "publicFullAddress",
  "publicCity",
  "publicHours",
  "publicHoursDays",
  "publicHoursOpen",
  "publicHoursClose",
  "phone",
  "whatsappPhone",
] as const;
let original: Record<string, unknown> = {};
let restoreZones: () => Promise<void> = async () => {};

test.beforeAll(async () => {
  const branch = await db.branch.findUniqueOrThrow({ where: { id: BRANCH } });
  original = Object.fromEntries(FIELDS.map((f) => [f, branch[f]]));
  restoreZones = await onlyDeliveryZone("zona urbana de Villa Ejemplo", 35, 150);
  await db.branch.update({
    where: { id: BRANCH },
    data: {
      onlineStoreEnabled: true,
      storePickupEnabled: false,
      storeDeliveryEnabled: true,
      storePaymentMethods: ["EFECTIVO", "TRANSFERENCIA"],
      storeReturnDays: 10,
      address: "CALLE EJEMPLO 10",
      publicFullAddress: null,
      publicCity: "Villa Ejemplo",
      publicHours: "texto viejo",
      publicHoursDays: [1, 2, 3, 4, 5, 6],
      publicHoursOpen: "09:00",
      publicHoursClose: "21:00",
      phone: "3334445555",
      whatsappPhone: "3331112222",
    },
  });

  const category = await db.productCategory.create({ data: { name: CATEGORY, businessUnit: "PET_SHOP" } });
  const stockCategory = await db.ingredientCategory.upsert({ where: { name: "Pet Shop" }, update: {}, create: { name: "Pet Shop" } });
  // Destacada (la más vieja), agotada (la más nueva) y una reciente.
  const rows = [
    ["featured", 100, 5, true, new Date(Date.now() - 3 * 86400000)],
    ["sold", 60, 0, false, new Date()],
    ["recent", 50, 3, false, new Date(Date.now() - 86400000)],
  ] as const;
  for (const [key, price, qty, featured, createdAt] of rows) {
    const product = await db.product.create({
      data: {
        name: NAMES[key],
        categoryId: category.id,
        type: "REVENTA_DIRECTA",
        isPerishable: false,
        featured,
        createdAt,
        variants: { create: [{ name: "Única", price }] },
        branchProducts: { create: { branchId: BRANCH } },
      },
      include: { variants: true },
    });
    const item = await db.ingredient.create({
      data: { name: `${NAMES[key]} — Única`, categoryId: stockCategory.id, kind: "ATOMICO", baseUnit: "PIEZA", purchaseUnit: "PIEZA" },
    });
    await db.productVariant.update({ where: { id: product.variants[0].id }, data: { stockItemId: item.id } });
    await db.inventoryStock.create({ data: { ingredientId: item.id, stockLocationId: "stock-branch-principal", quantity: qty } });
    ids[key] = product.id;
  }
});

test.afterAll(async () => {
  await db.branch.update({ where: { id: BRANCH }, data: original });
  await restoreZones();
  await db.product.updateMany({ where: { name: { in: Object.values(NAMES) } }, data: { isActive: false, showOnline: false } });
});

// Texto visible + metadatos + JSON-LD de la página.
async function pageText(page: Page) {
  return page.evaluate(() => {
    const metas = [...document.querySelectorAll("meta[name=description], meta[property^='og:']")].map((m) => m.getAttribute("content") ?? "");
    const ld = [...document.querySelectorAll("script[type='application/ld+json']")].map((s) => s.textContent ?? "");
    return [document.body.innerText, document.title, ...metas, ...ld].join("\n");
  });
}

test("con recoger apagado ninguna página lo menciona (texto, meta, Open Graph, JSON-LD)", async ({ page }) => {
  for (const path of ["/tienda", `/tienda/producto/${ids.featured}`, "/terminos"]) {
    await page.goto(`${PUBLIC}${path}`);
    const text = await pageText(page);
    expect(text, path).not.toMatch(/recog|recoge|pickup/i);
  }
  await page.goto(`${PUBLIC}/tienda`);
  await expect(page.locator("meta[name=description]")).toHaveAttribute("content", /te lo llevamos a domicilio/);
});

test("pie: domicilio con ciudad, horario armado y cada número con su etiqueta", async ({ page }) => {
  await page.goto(`${PUBLIC}/tienda`);
  const footer = page.locator("footer");
  await expect(footer.getByRole("link", { name: "Calle Ejemplo 10, Villa Ejemplo" })).toHaveAttribute("href", /google\.com\/maps/);
  await expect(footer).toContainText("Lunes a sábado · 9:00 a 21:00");
  await expect(footer).not.toContainText("texto viejo");
  await expect(footer).toContainText("WhatsApp 333 111 2222");
  await expect(footer.getByRole("link", { name: "333 111 2222" })).toHaveAttribute("href", "https://wa.me/523331112222");
  await expect(footer).toContainText("Teléfono 333 444 5555");
  await expect(footer.getByRole("link", { name: "333 444 5555" })).toHaveAttribute("href", "tel:3334445555");

  // Sin resultados, "Escríbenos" abre el mismo WhatsApp.
  await page.goto(`${PUBLIC}/tienda?q=xilofono`);
  await expect(page.getByRole("link", { name: "Escríbenos" })).toHaveAttribute("href", /^https:\/\/wa\.me\/523331112222\?/);
});

test("la ficha dice zona, costo y desde cuánto es gratis el envío", async ({ page }) => {
  await page.goto(`${PUBLIC}/tienda/producto/${ids.featured}`);
  await openFold(page, "Entrega y pago");
  await expect(page.getByText("Te lo llevamos en zona urbana de Villa Ejemplo")).toBeVisible();
  await expect(page.getByText(/Envío \$35 · Gratis desde \$150/)).toBeVisible();
  await expect(page.getByText("Pagas al recibir")).toBeVisible();
});

test("el carrito dice cuánto falta para el envío gratis y cuándo ya es gratis", async ({ page }) => {
  await page.goto(`${PUBLIC}/tienda/producto/${ids.featured}`);
  await addFromProduct(page);
  await page.goto(`${PUBLIC}/tienda/carrito`);
  const bar = page.getByTestId("barra-envio");
  await expect(bar).toContainText("Envío $35. Con $50 más, es gratis");
  await expect(page.getByTestId("carrito-total")).toHaveText("Total con envío$135");
  await page.getByRole("button", { name: "Pedir" }).click();
  await page.getByLabel("Tu WhatsApp").fill("5512345678");
  await page.getByLabel("Tu nombre").fill("Ana");
  await page.getByLabel("Calle, número y colonia").fill("Calle 1");
  await continueOrder(page);
  await expect(page.getByText("Con $50 más, tu envío es gratis.")).toBeVisible();
  await expect(page.getByTestId("pedir-pago")).toHaveText("Pagas al recibirEfectivo o transferencia");
  await expect(page.getByTestId("pedir-total")).toContainText("$135");
  await page.goBack();
  await page.getByRole("link", { name: "Volver a tu carrito" }).click();
  await page.getByRole("button", { name: `Agregar uno de ${NAMES.featured}` }).click();
  await expect(bar).toContainText("¡Envío gratis!");
  await expect(page.getByTestId("carrito-total")).toHaveText("Total con envío$200");
  await page.getByRole("button", { name: "Pedir" }).click();
  await continueOrder(page);
  await expect(page.getByRole("definition").filter({ hasText: "Gratis" })).toBeVisible();
  await expect(page.getByText(/tu envío es gratis/)).toHaveCount(0);
});

test("recomendados: destacada, luego la más reciente y la agotada al final", async ({ page }) => {
  // Con los agotados visibles (vienen ocultos por defecto desde la Fase 2).
  await page.goto(`${PUBLIC}/tienda?categoria=${encodeURIComponent(CATEGORY)}&disponibles=0`);
  const names = page.locator('a[href^="/tienda/producto/"]').filter({ hasText: "R0" });
  await expect(names).toHaveCount(3);
  const order = await names.evaluateAll((els) => els.map((el) => el.getAttribute("href")));
  expect(order).toEqual([`/tienda/producto/${ids.featured}`, `/tienda/producto/${ids.recent}`, `/tienda/producto/${ids.sold}`]);
});

test("términos con días y formas de pago de la configuración", async ({ page }) => {
  await page.goto(`${PUBLIC}/terminos`);
  await expect(page.getByRole("heading", { name: "Cambios (10 días)" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Lo principal" })).toContainText("10 díaspara cambiarlo");
  await page.getByRole("heading", { name: "Cambios (10 días)" }).click();
  await expect(page.getByText("10 días naturales")).toBeVisible();
  await page.getByRole("heading", { name: "Pedidos, entrega y pago" }).click();
  await expect(page.getByText(/Pagas al recibir: efectivo o transferencia\./)).toBeVisible();
});

test("Configuración: horario por días con vista previa, ciudad y días para cambios", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await loginAdmin(page);
  await page.goto("/configuracion/sitio-web");
  await expect(page.getByText("Así se ve en la tienda: Lunes a sábado · 9:00 a 21:00")).toBeVisible();
  await page.getByRole("button", { name: "sábado" }).click();
  await expect(page.getByText("Así se ve en la tienda: Lunes a viernes · 9:00 a 21:00")).toBeVisible();
  await page.getByLabel("Ciudad").fill("Villa Nueva");
  await page.getByRole("button", { name: "Guardar" }).first().click();
  await expect.poll(async () => (await db.branch.findUniqueOrThrow({ where: { id: BRANCH } })).publicHoursDays).toEqual([1, 2, 3, 4, 5]);
  expect((await db.branch.findUniqueOrThrow({ where: { id: BRANCH } })).publicCity).toBe("Villa Nueva");

  await page.getByLabel("Días para cambios").fill("15");
  await page.getByRole("checkbox", { name: "Tarjeta" }).check();
  await page.getByRole("button", { name: "Guardar" }).nth(1).click();
  await expect.poll(async () => (await db.branch.findUniqueOrThrow({ where: { id: BRANCH } })).storeReturnDays).toBe(15);
  expect((await db.branch.findUniqueOrThrow({ where: { id: BRANCH } })).storePaymentMethods).toEqual(["EFECTIVO", "TARJETA", "TRANSFERENCIA"]);
});

test("términos: WhatsApp y teléfono con su etiqueta y su enlace", async ({ page }) => {
  await page.goto(`${PUBLIC}/terminos`);
  const article = page.locator("article");
  await expect(article).toContainText("Contacto: WhatsApp 333 111 2222 · teléfono 333 444 5555");
  await expect(article.getByRole("link", { name: "333 111 2222" })).toHaveAttribute("href", "https://wa.me/523331112222");
  await expect(article.getByRole("link", { name: "333 444 5555" })).toHaveAttribute("href", "tel:3334445555");
});
