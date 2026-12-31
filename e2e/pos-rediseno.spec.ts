import { expect, test, type Page } from "@playwright/test";
import { addProduct, db, expectSaleRegistered, loginPin, payExactCash, PIN } from "./helpers";
import { DEFAULT_BRANCH_ID as BRANCH } from "../lib/constants";

// Rediseño del POS, fase 3: catálogo y cuenta.

const RUN = Date.now() % 1_000_000;
const TOY = `Cuerda R3 ${RUN}`;
const TOY_PRICE = 89;
let toyId = "";
const tables: string[] = [];

test.beforeAll(async () => {
  const category = await db.productCategory.create({ data: { name: `Juguetes R3 ${RUN}`, businessUnit: "PET_SHOP" } });
  const toy = await db.product.create({
    data: {
      name: TOY,
      categoryId: category.id,
      type: "REVENTA_DIRECTA",
      isPerishable: false,
      variants: { create: [{ name: "Única", price: TOY_PRICE }] },
      branchProducts: { create: { branchId: BRANCH } },
    },
  });
  toyId = toy.id;
});

test.afterAll(async () => {
  await db.product.update({ where: { id: toyId }, data: { isActive: false } });
  await db.sale.updateMany({
    where: { tableNumber: { in: tables }, status: "ABIERTA" },
    data: { status: "CANCELADA", cancelReason: "e2e" },
  });
});

const account = (page: Page) => page.getByRole("region", { name: "Cuenta" });
const amount = async (page: Page) =>
  Number((await page.getByTestId("total-cuenta").innerText()).replace(/[^\d.]/g, ""));

async function holdOnTable(page: Page, table: string) {
  tables.push(table);
  await page.getByRole("button", { name: "Mesa", exact: true }).click();
  await page.fill("#table-number", table);
  await page.getByRole("button", { name: "Dejar en espera" }).click();
  await expectSaleRegistered(page, "Pedido dejado en espera");
}

test("cuenta mixta: se deja en espera, se retoma desde la columna y se cobra con el mismo total", async ({ page }) => {
  await loginPin(page, PIN.ana);
  await addProduct(page, "Latte", ["Chico", "Caliente"]);
  await addProduct(page, TOY);
  await expect(page.getByTestId("subtotal-negocio")).toHaveCount(2);
  const total = await amount(page);
  expect(total).toBeGreaterThan(TOY_PRICE);
  const table = `R3A-${RUN}`;
  await holdOnTable(page, table);

  // La lista muestra las más antiguas: se dejan solo las de esta prueba.
  const others = await db.sale.findMany({ where: { status: "ABIERTA", tableNumber: { not: table } }, select: { id: true } });
  await db.sale.updateMany({ where: { id: { in: others.map((o) => o.id) } }, data: { status: "CANCELADA" } });
  try {
    await page.reload();
    const held = account(page).getByRole("region", { name: "En espera" });
    await held.getByRole("button", { name: new RegExp(`Mesa ${table}.*Retomar`) }).click();
  } finally {
    await db.sale.updateMany({ where: { id: { in: others.map((o) => o.id) } }, data: { status: "ABIERTA" } });
  }
  await expect(account(page).getByText("Ya en la cuenta")).toBeVisible();
  await expect(account(page)).toContainText(TOY);
  await expect(account(page).getByRole("region", { name: "En espera" })).toHaveCount(0);
  await payExactCash(page);
  const sale = await db.sale.findFirstOrThrow({ where: { tableNumber: table }, include: { items: true } });
  expect(sale.status).toBe("COMPLETADA");
  expect(sale.items).toHaveLength(2);
  expect(sale.total.toNumber()).toBe(total);
});

test("con la cuenta empezada, las cuentas en espera quedan en su botón con el número", async ({ page }) => {
  await loginPin(page, PIN.ana);
  await addProduct(page, TOY);
  const table = `R3B-${RUN}`;
  await holdOnTable(page, table);
  const open = await db.sale.count({ where: { branchId: BRANCH, status: "ABIERTA" } });
  await addProduct(page, TOY);
  await expect(account(page).getByRole("region", { name: "En espera" })).toHaveCount(0);
  await page.getByRole("button", { name: `Cuentas en espera (${open})` }).click();
  await expect(page.getByRole("dialog").locator("li", { hasText: `Mesa ${table}` })).toBeVisible();
});

test("Vaciar quita todo y Deshacer lo regresa igual", async ({ page }) => {
  await loginPin(page, PIN.ana);
  await expect(account(page).getByRole("button", { name: "Vaciar" })).toHaveCount(0);
  await addProduct(page, "Latte", ["Chico", "Caliente"]);
  await addProduct(page, TOY);
  await addProduct(page, TOY);
  const total = await amount(page);
  const card = page.getByTestId("tarjeta-pos").filter({ hasText: TOY });
  await page.getByLabel("Buscar en todo el menú").fill(TOY);
  await expect(card.getByTestId("tarjeta-cantidad")).toContainText("2");

  await account(page).getByRole("button", { name: "Vaciar" }).click();
  await expect(page.getByTestId("linea-cuenta")).toHaveCount(0);
  await expect(card.getByTestId("tarjeta-cantidad")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Cobrar", exact: true })).toBeDisabled();

  await page.getByRole("status").filter({ hasText: "Cuenta vacía." }).getByRole("button", { name: "Deshacer" }).click();
  await expect(page.getByTestId("linea-cuenta")).toHaveCount(2);
  expect(await amount(page)).toBe(total);
  await account(page).getByRole("button", { name: "Vaciar" }).click();
});

test("Total sin nada por calcular; Subtotal con una promoción encendida", async ({ page }) => {
  const [promotions, combos] = await Promise.all([
    db.promotion.findMany({ where: { isActive: true }, select: { id: true } }),
    db.combo.findMany({ where: { isActive: true }, select: { id: true } }),
  ]);
  await db.promotion.updateMany({ data: { isActive: false } });
  await db.combo.updateMany({ data: { isActive: false } });
  const promo = await db.promotion.create({ data: { name: `Promo R3 ${RUN}`, category: "DOS_POR_UNO", isActive: false } });
  try {
    await loginPin(page, PIN.ana);
    await addProduct(page, TOY);
    await expect(account(page).getByText("Total", { exact: true }).filter({ visible: true })).toHaveCount(1);
    await expect(account(page).getByText("Descuentos y propina, al cobrar")).toHaveCount(0);
    await db.promotion.update({ where: { id: promo.id }, data: { isActive: true } });
    await page.reload();
    await expect(account(page).getByText("Subtotal", { exact: true })).toBeVisible();
    await expect(account(page).getByText("Descuentos y propina, al cobrar")).toBeVisible();
  } finally {
    await db.promotion.delete({ where: { id: promo.id } });
    await db.promotion.updateMany({ where: { id: { in: promotions.map((p) => p.id) } }, data: { isActive: true } });
    await db.combo.updateMany({ where: { id: { in: combos.map((c) => c.id) } }, data: { isActive: true } });
  }
});

test.describe("tablet 1180×820", () => {
  test.use({ viewport: { width: 1180, height: 820 } });

  test("se ven 12 tarjetas: 4 columnas por 3 filas", async ({ page }) => {
    await loginPin(page, PIN.ana);
    await expect(page.getByTestId("tarjeta-pos").first()).toBeVisible();
    // A la vista = la foto completa arriba de la barra de sesión.
    const seen = await page.evaluate(() => {
      const bottom = document.querySelector('footer[aria-label="Sesión"]')!.getBoundingClientRect().top;
      return [...document.querySelectorAll('[data-testid="tarjeta-pos"]')].filter(
        (el) => el.firstElementChild!.getBoundingClientRect().bottom <= bottom
      ).length;
    });
    expect(seen).toBeGreaterThanOrEqual(12);
  });

  test("la tarjeta es un botón, con foto de 108 px y sin inicial", async ({ page }) => {
    await loginPin(page, PIN.ana);
    await page.getByLabel("Buscar en todo el menú").fill(TOY);
    const card = page.getByRole("button", { name: new RegExp(`^${TOY}`) });
    await expect(card).toHaveCount(1);
    const photo = card.locator("> span").first();
    expect((await photo.boundingBox())!.height).toBe(108);
    await expect(photo).toHaveText("");
    await expect(photo.locator("svg")).toBeVisible();
  });
});

for (const [width, height] of [
  [390, 844],
  [768, 1024],
  [1024, 768],
  [1180, 820],
  [1440, 900],
] as const) {
  test(`sin desplazamiento horizontal a ${width} px, con la cuenta armada`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await loginPin(page, PIN.ana);
    await addProduct(page, "Latte", ["Chico", "Caliente"]);
    await addProduct(page, TOY);
    await page.getByRole("navigation", { name: "Categorías" }).getByRole("button", { name: "Cafetería" }).click();
    await page.getByRole("navigation", { name: "Categorías" }).getByRole("button", { name: "Café y Espresso" }).click();
    const wide = () =>
      page.evaluate(() => {
        const out: string[] = [];
        if (document.documentElement.scrollWidth > window.innerWidth) out.push("página");
        const catalog = document.querySelector<HTMLElement>('[data-testid="catalogo-pos"]')!;
        if (catalog.scrollWidth > catalog.clientWidth) out.push("catálogo");
        for (const el of document.querySelectorAll<HTMLElement>("#cuenta, #cuenta *")) {
          const style = getComputedStyle(el);
          if (/(auto|scroll|hidden)/.test(style.overflowX) && !el.matches(".truncate, .sr-only, input") && el.scrollWidth > el.clientWidth + 1) {
            out.push(el.className);
          }
        }
        return out;
      });
    expect(await wide()).toEqual([]);
    if (width < 768) {
      await page.getByRole("button", { name: /^Ver cuenta · 2 piezas/ }).click();
      await expect(page.getByTestId("linea-cuenta")).toHaveCount(2);
      expect(await wide()).toEqual([]);
      await account(page).getByRole("button", { name: "Seguir agregando" }).click();
      await expect(page.getByRole("button", { name: /^Ver cuenta/ })).toBeVisible();
    }
  });
}
