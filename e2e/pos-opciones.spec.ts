import { expect, test, type Page } from "@playwright/test";
import { addProduct, db, ensureShotExtra, expectSaleRegistered, loginPin, payExactCash, PIN } from "./helpers";
import { DEFAULT_BRANCH_ID as BRANCH } from "../lib/constants";

// Rediseño del POS, fase 4: opciones en el lugar del catálogo y "Cambiar".

const RUN = Date.now() % 1_000_000;
const SHAKE = `Malteada R4 ${RUN}`;
const TOY = `Pelota R4 ${RUN}`;
let productIds: string[] = [];

test.beforeAll(async () => {
  await ensureShotExtra();
  const cafe = await db.productCategory.create({ data: { name: `Bebidas R4 ${RUN}`, businessUnit: "CAFE" } });
  const pet = await db.productCategory.create({ data: { name: `Juguetes R4 ${RUN}`, businessUnit: "PET_SHOP" } });
  const variant = (name: string, price: number) => ({
    name,
    price,
    modifierGroups: {
      create: [
        {
          name: "Sabor",
          isRequired: true,
          options: { create: [{ name: "Chocolate" }, { name: "Fresa", priceDelta: 4 }] },
        },
      ],
    },
  });
  const shake = await db.product.create({
    data: {
      name: SHAKE,
      categoryId: cafe.id,
      type: "REVENTA_DIRECTA",
      isPerishable: false,
      variants: { create: [variant("Chico", 40), variant("Grande", 52)] },
      branchProducts: { create: { branchId: BRANCH } },
    },
  });
  const toy = await db.product.create({
    data: {
      name: TOY,
      categoryId: pet.id,
      type: "REVENTA_DIRECTA",
      isPerishable: false,
      variants: { create: [{ name: "Única", price: 60 }] },
      branchProducts: { create: { branchId: BRANCH } },
    },
  });
  productIds = [shake.id, toy.id];
});

test.afterAll(async () => {
  await db.product.updateMany({ where: { id: { in: productIds } }, data: { isActive: false } });
});

const account = (page: Page) => page.getByRole("region", { name: "Cuenta" });
const panel = (page: Page, name: string) => page.getByRole("dialog", { name });
const amount = async (page: Page) =>
  Number((await page.getByTestId("total-cuenta").innerText()).replace(/[^\d.]/g, ""));

async function open(page: Page, name: string) {
  await page.getByLabel("Buscar en todo el menú").fill(name);
  await page.getByTestId("tarjeta-pos").filter({ hasText: name }).first().click();
}

test("el botón pide el grupo que falta y luego agrega la cantidad elegida; Deshacer la quita", async ({ page }) => {
  await loginPin(page, PIN.ana);
  await open(page, SHAKE);
  const options = panel(page, SHAKE);
  await expect(options.getByRole("button", { name: "Elige el sabor" })).toBeDisabled();
  await expect(options.getByText("Elige uno")).toBeVisible();
  // Precio de cada tamaño y costo extra a la vista.
  await expect(options.getByRole("button", { name: "Grande", exact: true })).toContainText("$52.00");
  await expect(options.getByRole("button", { name: "Fresa", exact: true })).toContainText("+$4.00");
  await options.getByRole("button", { name: "Fresa", exact: true }).click();
  await expect(options.getByText("Elige uno")).toHaveCount(0);
  await expect(options.getByTestId("total-producto")).toHaveText("$44.00");
  await options.getByRole("button", { name: "Grande", exact: true }).click();
  await options.getByRole("button", { name: `Agregar uno de ${SHAKE}` }).click();
  await options.getByRole("button", { name: "Agregar $112.00" }).click();
  await expect(options).toBeHidden();

  const line = page.getByTestId("linea-cuenta");
  await expect(line).toHaveCount(1);
  await expect(line.getByLabel("Cantidad: 2")).toBeVisible();
  expect(await amount(page)).toBe(112);
  await page
    .locator('[data-toast-placement="catalogo"]')
    .filter({ hasText: `${SHAKE} · Grande agregado` })
    .getByRole("button", { name: "Deshacer" })
    .click();
  await expect(line).toHaveCount(0);
});

test("Cambiar abre la línea con sus opciones y guarda sobre la misma, con cantidad, extras y nota", async ({ page }) => {
  await loginPin(page, PIN.ana);
  await open(page, "Latte");
  const options = panel(page, "Latte");
  await options.getByRole("button", { name: "Chico", exact: true }).click();
  await options.getByRole("button", { name: "Caliente", exact: true }).click();
  await options.getByRole("button", { name: /^Soya/ }).click();
  await options.getByRole("button", { name: /^Agregar Shot/ }).click();
  await options.getByLabel("Nota para barra").fill("bien caliente");
  await options.getByRole("button", { name: "Agregar uno de Latte" }).click();
  await options.getByRole("button", { name: /^Agregar \$/ }).click();
  await addProduct(page, TOY);
  const lines = page.getByTestId("linea-cuenta");
  await expect(lines).toHaveCount(2);
  const latte = lines.filter({ hasText: "Latte" });

  // El juguete no tiene nada que elegir.
  await expect(account(page).getByRole("button", { name: /^Cambiar / })).toHaveCount(1);
  await latte.getByRole("button", { name: /^Cambiar Latte/ }).click();
  for (const name of ["Chico", "Caliente"]) {
    await expect(options.getByRole("button", { name, exact: true })).toHaveAttribute("aria-pressed", "true");
  }
  await expect(options.getByRole("button", { name: /^Soya/ })).toHaveAttribute("aria-pressed", "true");
  await expect(options.getByRole("button", { name: "Agregar Shot (llevas 1)" })).toBeVisible();
  await expect(options.getByLabel("Nota para barra")).toHaveValue("bien caliente");
  await expect(options.getByLabel("Cantidad: 2")).toBeVisible();

  // Volver no cambia nada.
  await options.getByRole("button", { name: "Grande", exact: true }).click();
  await options.getByRole("button", { name: "Volver sin cambiar" }).click();
  await expect(latte).toContainText("Chico");

  // La cantidad cambiada en la cuenta mientras tanto es la que vale.
  await latte.getByRole("button", { name: /^Cambiar Latte/ }).click();
  await latte.getByRole("button", { name: /^Agregar uno de/ }).click();
  await expect(options.getByLabel("Cantidad: 3")).toBeVisible();
  await options.getByRole("button", { name: "Grande", exact: true }).click();
  await options.getByRole("button", { name: /^Guardar \$/ }).click();
  await expect(options).toBeHidden();
  await expect(lines).toHaveCount(2);
  await expect(latte).toContainText("Grande");
  await expect(latte).toContainText("Soya");
  await expect(latte).toContainText("+ Shot");
  await expect(latte).toContainText("bien caliente");
  await expect(latte.getByLabel("Cantidad: 3")).toBeVisible();

  const total = await amount(page);
  await payExactCash(page);
  const sale = await db.sale.findFirstOrThrow({
    orderBy: { createdAt: "desc" },
    include: { items: { include: { productVariant: true, modifiers: true, ingredientAdjustments: true } } },
  });
  expect(sale.subtotal.toNumber()).toBe(total);
  expect(sale.items).toHaveLength(2);
  const item = sale.items.find((i) => i.ingredientAdjustments.length > 0)!;
  expect(item.quantity).toBe(3);
  expect(item.notes).toBe("bien caliente");
  expect(item.productVariant!.name).toBe("Grande");
  expect(item.modifiers).toHaveLength(1);
});

test("quitar la línea que se está cambiando cierra sus opciones", async ({ page }) => {
  await loginPin(page, PIN.ana);
  await addProduct(page, "Latte", ["Chico", "Caliente"]);
  await account(page).getByRole("button", { name: /^Cambiar Latte/ }).click();
  await expect(panel(page, "Latte")).toBeVisible();
  await account(page).getByRole("button", { name: /^Quitar Latte/ }).click();
  await expect(panel(page, "Latte")).toBeHidden();
  await expect(page.getByTestId("linea-cuenta")).toHaveCount(0);
});

test("lo ya registrado en una cuenta en espera no lleva Cambiar; la ronda nueva sí", async ({ page }) => {
  const table = `R4-${RUN}`;
  await loginPin(page, PIN.ana);
  await page.getByRole("button", { name: "Mesa", exact: true }).click();
  await page.fill("#table-number", table);
  await addProduct(page, "Latte", ["Chico", "Caliente"]);
  await page.getByRole("button", { name: "Dejar en espera" }).click();
  await expectSaleRegistered(page, "Pedido dejado en espera");
  try {
    await page.getByRole("button", { name: /^Cuentas en espera/ }).click();
    await page.getByRole("dialog").locator("li", { hasText: `Mesa ${table}` }).getByRole("button", { name: /Retomar/ }).click();
    await expect(account(page).getByText("Ya en la cuenta")).toBeVisible();
    await expect(account(page).getByRole("button", { name: /^Cambiar Latte/ })).toHaveCount(0);
    await addProduct(page, "Latte", ["Grande", "Caliente"]);
    await expect(account(page).getByRole("button", { name: /^Cambiar Latte/ })).toHaveCount(1);
  } finally {
    await db.sale.updateMany({ where: { tableNumber: table }, data: { status: "CANCELADA", cancelReason: "e2e" } });
  }
});

test("tablet: ocupa el catálogo con la cuenta a la vista, y al volver sigue la misma categoría", async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await loginPin(page, PIN.ana);
  const chip = page.getByRole("navigation", { name: "Categorías" }).getByRole("button", { name: "Café y Espresso", exact: true });
  await chip.click();
  await page.getByTestId("tarjeta-pos").filter({ hasText: "Latte" }).first().click();
  const options = panel(page, "Latte");
  await expect(options).toBeVisible();
  const box = (await options.boundingBox())!;
  const cuenta = (await account(page).boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(cuenta.x + 1);
  await expect(chip).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(options).toBeHidden();
  await expect(chip).toHaveAttribute("aria-pressed", "true");
});

test("celular: opciones a pantalla completa, también desde la cuenta, y sin desplazamiento lateral", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await loginPin(page, PIN.ana);
  await open(page, "Latte");
  const options = panel(page, "Latte");
  expect(await options.boundingBox()).toEqual({ x: 0, y: 0, width: 390, height: 844 });
  expect(await options.evaluate((el) => [...el.querySelectorAll("*")].filter((n) => n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).overflowX !== "visible" && !n.matches("input,.sr-only")).length)).toBe(0);
  // Lo de atrás no recibe foco.
  expect(await page.getByTestId("catalogo-pos").evaluate((el) => !!el.closest("[inert]"))).toBe(true);
  await options.getByRole("button", { name: /^Agregar \$/ }).click();
  await expect(options).toBeHidden();

  await page.getByRole("button", { name: /^Ver cuenta/ }).click();
  await account(page).getByRole("button", { name: /^Cambiar Latte/ }).click();
  expect(await options.boundingBox()).toEqual({ x: 0, y: 0, width: 390, height: 844 });
  await options.getByRole("button", { name: "Grande", exact: true }).click();
  await options.getByRole("button", { name: /^Guardar \$/ }).click();
  // Regresa a la cuenta, no al catálogo.
  await expect(account(page).getByTestId("linea-cuenta")).toContainText("Grande");
  await account(page).getByRole("button", { name: "Vaciar" }).click();
});
