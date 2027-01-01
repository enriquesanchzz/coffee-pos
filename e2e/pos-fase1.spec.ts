import { test, expect, type Locator, type Page } from "@playwright/test";
import { db, ensureShotExtra, loginPin, PIN } from "./helpers";
import { DEFAULT_BRANCH_ID as BRANCH } from "../lib/constants";

// Rediseño UX del POS, fase 1 (auditoría 11/12/2026): espacio garantizado
// para el catálogo, un toque para productos de tienda, pie del diálogo en
// una fila, atajos de teclado y cobro que no se mueve al cambiar de método.

const RUN = Date.now() % 1_000_000;
const TOY = `Pelota F1 ${RUN}`;
const CUSTOMER = `Cliente F1 ${RUN}`;

let shiftId = "";
let shiftOpenedAt = new Date();
let toyProductId = "";

test.beforeAll(async () => {
  const shift = await db.shift.findFirstOrThrow({ where: { status: "ABIERTO" } });
  shiftId = shift.id;
  shiftOpenedAt = shift.openedAt;
  await ensureShotExtra();
  const category = await db.productCategory.create({ data: { name: `Juguetes F1 ${RUN}`, businessUnit: "PET_SHOP" } });
  const toy = await db.product.create({
    data: {
      name: TOY,
      categoryId: category.id,
      type: "REVENTA_DIRECTA",
      isPerishable: false,
      variants: { create: [{ name: "Única", price: 89 }] },
      branchProducts: { create: { branchId: BRANCH } },
    },
  });
  toyProductId = toy.id;
  await db.customer.create({
    data: { name: CUSTOMER, phone: `33${String(RUN).padStart(8, "0")}`, pets: { create: [{ name: "Firulais F1", species: "PERRO" }] } },
  });
});

test.afterAll(async () => {
  await db.shift.update({ where: { id: shiftId }, data: { openedAt: shiftOpenedAt } });
  await db.product.update({ where: { id: toyProductId }, data: { isActive: false } });
});

async function overdueShift() {
  await db.shift.update({ where: { id: shiftId }, data: { openedAt: new Date(Date.now() - 30 * 3_600_000) } });
}

async function pickCustomer(page: Page) {
  await page.locator("#customer").fill(CUSTOMER);
  await page.getByRole("option", { name: new RegExp(`^${CUSTOMER}`) }).click();
  await expect(page.getByTestId("cliente-chip")).toContainText(CUSTOMER);
}

// Filas completas de tarjetas que caben de la primera al borde de abajo (sin
// recorrer nada).
async function productRowsThatFit(page: Page) {
  return page.evaluate(() => {
    const card = document.querySelector('[data-testid="catalogo-pos"] [data-testid="tarjeta-pos"]');
    if (!card) return 0;
    const r = card.getBoundingClientRect();
    const bottom = window.innerHeight;
    const gap = 12;
    return Math.floor((bottom - r.top + gap) / (r.height + gap));
  });
}

async function openLeafCategory(page: Page) {
  await page.getByRole("button", { name: "Bocadillos", exact: true }).click();
  // Las subcategorías salen en una segunda fila; la primera es "Todo".
  await page.getByRole("group", { name: "Subcategorías de Bocadillos" }).getByRole("button").nth(1).click();
  await expect(page.locator('[data-testid="catalogo-pos"] [data-testid="tarjeta-pos"]').first()).toBeVisible();
}

for (const [width, height] of [
  [1024, 768],
  [1440, 900],
] as const) {
  test.describe(`${width}×${height}`, () => {
    test.use({ viewport: { width, height } });

    test("con cliente y aviso de turno se ven al menos 2 filas de productos", async ({ page }) => {
      await overdueShift();
      await loginPin(page, PIN.ana);
      await page.getByRole("button", { name: "Para llevar" }).click();
      await pickCustomer(page);
      await expect(page.getByTestId("aviso-turno-abierto")).toBeVisible();
      await openLeafCategory(page);
      expect(await productRowsThatFit(page)).toBeGreaterThanOrEqual(2);
      // El aviso es de una línea y el cliente, un chip de una fila.
      expect((await page.getByTestId("aviso-turno-abierto").boundingBox())!.height).toBeLessThanOrEqual(48);
      expect((await page.getByTestId("cliente-chip-fila").boundingBox())!.height).toBeLessThanOrEqual(48);
      if (width >= 1440) {
        // Encabezado en una sola fila.
        expect((await page.getByTestId("fila-buscador").boundingBox())!.height).toBeLessThanOrEqual(56);
      }
    });
  });
}

test("el chip del cliente se expande con sus mascotas y se quita con la X", async ({ page }) => {
  await loginPin(page, PIN.ana);
  await page.getByRole("button", { name: "Para llevar" }).click();
  await pickCustomer(page);
  await expect(page.getByRole("button", { name: "Mascotas (1)" })).toHaveCount(0);
  await page.getByTestId("cliente-chip").click();
  await expect(page.getByTestId("cliente-chip")).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("button", { name: "Mascotas (1)" })).toBeVisible();
  await page.getByRole("button", { name: "Quitar cliente" }).click();
  await expect(page.getByTestId("cliente-chip")).toHaveCount(0);
  await expect(page.locator("#customer")).toBeVisible();
});

test("el aviso de turno se oculta por la sesión y vuelve en otra", async ({ page, browser }) => {
  await overdueShift();
  await loginPin(page, PIN.ana);
  await page.getByRole("button", { name: "Ocultar aviso" }).click();
  await expect(page.getByTestId("aviso-turno-abierto")).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("caja-abierta-por")).toBeVisible();
  await expect(page.getByTestId("aviso-turno-abierto")).toHaveCount(0);

  const other = await browser.newPage();
  try {
    await loginPin(other, PIN.ana);
    await expect(other.getByTestId("aviso-turno-abierto")).toBeVisible();
  } finally {
    await other.close();
  }
});

test("un toque agrega un producto de tienda, con aviso y Deshacer", async ({ page }) => {
  await loginPin(page, PIN.ana);
  await page.getByLabel("Buscar en todo el menú").fill(TOY);
  await page.getByTestId("tarjeta-pos").filter({ hasText: TOY }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const cart = page.getByRole("region", { name: "Cuenta" });
  await expect(cart.getByText(TOY)).toBeVisible();
  const toast = page.locator('[data-toast-placement="catalogo"]').filter({ hasText: `${TOY} agregado` });
  await expect(toast).toBeVisible();
  await toast.getByRole("button", { name: "Deshacer" }).click();
  await expect(cart.getByText(TOY)).toHaveCount(0);
});

test("Latte Mediano + Soya + shot + juguete en 9 toques o menos", async ({ page }) => {
  await loginPin(page, PIN.ana);
  let taps = 0;
  const tap = async (locator: Locator) => {
    taps++;
    await locator.click();
  };
  const search = page.getByLabel("Buscar en todo el menú");
  // Escribir no cuenta como toque; cada clic sí.
  await search.fill("Latte");
  await tap(page.getByTestId("tarjeta-pos").filter({ hasText: /^L?Latte/ }).first());
  const dialog = page.getByRole("dialog");
  await tap(dialog.getByRole("button", { name: "Mediano", exact: true }));
  await tap(dialog.getByRole("button", { name: /^Soya/ }));
  // Extra curado: un toque (fase 2).
  await tap(dialog.getByRole("button", { name: /^Agregar Shot/ }));
  await tap(dialog.getByRole("button", { name: /^Agregar \$/ }));
  await expect(dialog).toBeHidden();
  await search.fill(TOY);
  await tap(page.getByTestId("tarjeta-pos").filter({ hasText: TOY }));
  const cart = page.getByRole("region", { name: "Cuenta" });
  await expect(cart.getByText(TOY)).toBeVisible();
  await expect(cart.getByText(/Latte/).first()).toBeVisible();
  await expect(cart.getByText(/\+ Shot/)).toBeVisible();
  expect(taps).toBeLessThanOrEqual(9);
});

test("opciones: pie en una fila y ejemplo de nota según el producto", async ({ page }) => {
  await loginPin(page, PIN.ana);
  await page.getByLabel("Buscar en todo el menú").fill("Latte");
  await page.getByTestId("tarjeta-pos").filter({ hasText: /Latte/ }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Nota para barra")).toHaveAttribute("placeholder", /sin azúcar/);
  const amount = (await dialog.getByLabel(/^Cantidad: /).boundingBox())!;
  const add = (await dialog.getByRole("button", { name: /^Agregar \$/ }).boundingBox())!;
  // Misma fila: el botón (con el total) está a la derecha de la cantidad y se
  // cruzan en vertical.
  await expect(dialog.getByRole("button", { name: /^Agregar \$/ }).getByTestId("total-producto")).toBeVisible();
  expect(add.x).toBeGreaterThan(amount.x + amount.width - 1);
  expect(add.y).toBeLessThan(amount.y + amount.height);
  expect(amount.y).toBeLessThan(add.y + add.height);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  // Comida de la cafetería (reventa): sigue abriendo el diálogo, para la
  // nota ("de pavo"), y el ejemplo ya no es de bebida.
  await page.getByLabel("Buscar en todo el menú").fill("Bagel Chipotle");
  await page.getByTestId("tarjeta-pos").filter({ hasText: "Bagel Chipotle" }).first().click();
  await expect(page.getByRole("dialog").getByLabel("Nota", { exact: true })).toHaveAttribute("placeholder", /de pavo/);
});

test("atajos: / busca, Enter agrega el único resultado, F2 cobra y Esc regresa", async ({ page }) => {
  await loginPin(page, PIN.ana);
  await page.getByRole("button", { name: /Cambiar de empleado$/ }).click();
  await expect(page.getByRole("dialog").getByTestId("atajos-pos")).toContainText("F2");
  await page.keyboard.press("Escape");
  await page.locator("body").click({ position: { x: 100, y: 300 } });
  await page.keyboard.press("/");
  const search = page.getByLabel("Buscar en todo el menú");
  await expect(search).toBeFocused();
  await page.keyboard.type(TOY);
  await page.keyboard.press("Enter");
  const cart = page.getByRole("region", { name: "Cuenta" });
  await expect(cart.getByText(TOY)).toBeVisible();
  await expect(search).toHaveValue("");

  await search.blur();
  await page.keyboard.press("F2");
  await expect(page.getByRole("button", { name: "Atrás" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Atrás" })).toBeHidden();
  await expect(cart.getByText(TOY)).toBeVisible();

  // Con el cobro abierto y el efectivo exacto, F2 cobra.
  await page.keyboard.press("F2");
  await page.getByRole("button", { name: "Exacto" }).click();
  await page.keyboard.press("F2");
  await expect(page.locator("[data-receipt]").filter({ hasText: "Venta registrada" })).toBeVisible();
  await page.locator("[data-receipt]").getByRole("button", { name: /^(Nueva venta|Listo)$/ }).click();
});

test("cobro: el botón de cobrar no se mueve al cambiar de método de pago", async ({ page }) => {
  await loginPin(page, PIN.ana);
  await page.getByLabel("Buscar en todo el menú").fill(TOY);
  await page.getByTestId("tarjeta-pos").filter({ hasText: TOY }).click();
  await page.getByRole("button", { name: "Cobrar", exact: true }).click();
  const confirm = page.locator('[data-shortcut="cobrar"]:visible');
  await expect(confirm).toBeVisible();
  const methods = page.getByRole("group", { name: "Método de pago" }).getByRole("button");
  const positions: number[] = [];
  expect(await methods.count()).toBeGreaterThanOrEqual(2);
  for (let i = 0; i < (await methods.count()); i++) {
    await methods.nth(i).click();
    await expect(methods.nth(i)).toHaveAttribute("aria-pressed", "true");
    positions.push(Math.round((await confirm.boundingBox())!.y));
  }
  expect(new Set(positions).size).toBe(1);
  await page.getByRole("button", { name: "Atrás" }).click();
});
