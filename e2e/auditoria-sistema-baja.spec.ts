import { expect, test } from "@playwright/test";
import { db, loginAdmin, loginPin, PIN } from "./helpers";
import { DEFAULT_STOCK_LOCATION_ID } from "../lib/constants";

// Auditoría del sistema 10/12/2026 — prioridad baja (S6–S13).
const RUN = String(Date.now() % 100_000_000).padStart(8, "0");

test.describe("S6 stock bajo", () => {
  const NAME = `Bolsas S6 ${RUN}`;
  let ingredientId = "";
  let supplierName = "";

  test.beforeAll(async () => {
    const category = await db.ingredientCategory.upsert({ where: { name: "Desechables" }, update: {}, create: { name: "Desechables" } });
    const ingredient = await db.ingredient.create({
      data: { name: NAME, categoryId: category.id, kind: "ATOMICO", baseUnit: "PIEZA", purchaseUnit: "PIEZA" },
    });
    ingredientId = ingredient.id;
    await db.inventoryStock.create({ data: { ingredientId, stockLocationId: DEFAULT_STOCK_LOCATION_ID, quantity: -2 } });
    // El último proveedor activo (no el primero de la lista) es el que lo cotiza.
    const suppliers = await db.supplier.findMany({ where: { isActive: true }, orderBy: { name: "asc" } });
    const supplier = suppliers[suppliers.length - 1];
    supplierName = supplier.name;
    await db.ingredientSupplier.create({
      data: { ingredientId, supplierId: supplier.id, cost: 1.5, costUnit: "PIEZA", isSelected: true },
    });
  });

  test.afterAll(async () => {
    await db.ingredient.update({ where: { id: ingredientId }, data: { isActive: false } });
  });

  test("Resumen: cuántos faltan y Pedir lleva a Compras", async ({ page }) => {
    await loginAdmin(page);
    const row = page.getByTestId("stock-resumen");
    await expect(row).toContainText(/\d+ artículos? por resurtir/);
    await expect(row).toContainText(/\d+ en negativo/);
    await row.getByRole("link", { name: "Pedir lo que falta" }).click();
    await page.waitForURL("**/compras");
    await expect(page.getByTestId("stock-bajo")).toContainText(NAME);
  });

  for (const path of ["/compras"]) {
    test(`${path}: unidad, "negativo", 12 px y Pedir con el insumo elegido`, async ({ page }) => {
      await loginAdmin(page);
      await page.goto(path);
      const row = page.getByTestId("stock-bajo").locator("div.flex.items-center.justify-between").filter({ hasText: NAME });
      await expect(row).toContainText("negativo");
      await expect(row).toContainText("-2 pza");
      await expect(row).not.toContainText("PIEZA");
      const badge = row.getByText("negativo");
      expect(parseFloat(await badge.evaluate((el) => getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(12);

      await row.getByRole("link", { name: `Pedir ${NAME}` }).click();
      await page.waitForURL(`**/compras/nueva?insumo=${ingredientId}`);
      await expect(page.getByRole("combobox", { name: "Insumo" }).first()).toHaveValue(NAME);
      await expect(page.getByLabel("Proveedor")).toHaveValue(
        (await db.supplier.findFirstOrThrow({ where: { name: supplierName } })).id
      );
    });
  }
});

test("S7 Ventas: Desde después de Hasta avisa y se intercambian", async ({ page }) => {
  await loginAdmin(page);
  await page.goto("/ventas?from=2026-12-10&to=2026-12-01");
  await expect(page.getByTestId("fechas-intercambiadas")).toBeVisible();
  await expect(page.locator("#v-from")).toHaveValue("2026-12-01");
  await expect(page.locator("#v-to")).toHaveValue("2026-12-10");
  await page.goto("/ventas?from=2026-12-01&to=2026-12-10");
  await expect(page.getByTestId("fechas-intercambiadas")).toHaveCount(0);
});

test("S8 cumpleaños de mascota sin fechas futuras", async ({ page }) => {
  const customer = await db.customer.create({ data: { name: `Dueña S8 ${RUN}` } });
  try {
    await loginAdmin(page);
    await page.goto(`/clientes/${customer.id}`);
    await page.getByRole("button", { name: /Agregar mascota/ }).first().click();
    await expect(page.locator("#pet-birthday")).toHaveAttribute("max", /^\d{4}-\d{2}-\d{2}$/);
  } finally {
    await db.customer.delete({ where: { id: customer.id } });
  }
});

test("S9 buscar 'latte2' + Enter no se toma como código de barras", async ({ page }) => {
  await loginPin(page, PIN.ana);
  const search = page.getByLabel("Buscar en todo el menú");
  await search.fill("latte2");
  await search.press("Enter");
  await expect(page.getByText(/No hay ningún producto con el código/)).toHaveCount(0);
  await expect(search).toHaveValue("latte2");
});

test("S11 Negocio avisa si falta el domicilio completo", async ({ page }) => {
  const branch = await db.branch.findFirstOrThrow();
  const previous = branch.publicFullAddress;
  try {
    await db.branch.update({ where: { id: branch.id }, data: { publicFullAddress: null } });
    await loginAdmin(page);
    await page.goto("/configuracion");
    await expect(page.getByTestId("falta-domicilio-completo")).toBeVisible();
    await expect(page.getByLabel("Dirección corta (ticket)")).toHaveAttribute("aria-describedby", "business-address-hint");

    await db.branch.update({ where: { id: branch.id }, data: { publicFullAddress: "Calle Ejemplo 10, Centro, 12345 Villa Ejemplo, Jal." } });
    await page.reload();
    await expect(page.getByTestId("falta-domicilio-completo")).toHaveCount(0);
    await expect(page.getByText(/usan el domicilio completo: Calle Ejemplo 10, Centro/)).toBeVisible();
  } finally {
    await db.branch.update({ where: { id: branch.id }, data: { publicFullAddress: previous } });
  }
});

test("S13 Promociones con la misma mayúscula que Descuentos", async ({ page }) => {
  const promo = await db.promotion.create({ data: { name: `Promo S13 ${RUN}`, category: "DOS_POR_UNO", isActive: true } });
  try {
    await loginAdmin(page);
    await page.goto("/promociones");
    const active = page.getByRole("region", { name: "Se aplican solas al cobrar" });
    await expect(active.getByRole("switch", { name: `Aplicar ${promo.name}` })).toBeChecked();
    await expect(page.getByText("activo", { exact: true })).toHaveCount(0);
  } finally {
    await db.promotion.delete({ where: { id: promo.id } });
  }
});
