import { expect, test } from "@playwright/test";
import { db, loginAdmin } from "./helpers";

// Cambio de precios en lote (Productos → Cambiar precios): filtrar, regla con
// redondeo, vista previa, quitar productos de la selección, aplicar, y
// deshacer sin pisar un precio que se cambió después.
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const BRANCH = "branch-principal";
const NAMES = { a: `Hueso Lote ${STAMP}`, b: `Pelota Lote ${STAMP}`, c: `Cepillo Lote ${STAMP}` };
const ids: Record<string, string> = {};

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const category = await db.productCategory.create({ data: { name: `Lote E2E ${STAMP}`, businessUnit: "PET_SHOP" } });
  for (const [key, price] of [["a", 100], ["b", 135], ["c", 50]] as const) {
    const product = await db.product.create({
      data: {
        name: NAMES[key],
        categoryId: category.id,
        type: "REVENTA_DIRECTA",
        isPerishable: false,
        variants: { create: [{ name: "Única", price }] },
        branchProducts: { create: { branchId: BRANCH } },
      },
      include: { variants: true },
    });
    ids[key] = product.variants[0].id;
  }
});

test.afterAll(async () => {
  await db.product.updateMany({ where: { name: { contains: `Lote ${STAMP}` } }, data: { isActive: false } });
});

async function priceOf(key: string) {
  return (await db.productVariant.findUniqueOrThrow({ where: { id: ids[key] } })).price.toNumber();
}

test("sube precios en lote con redondeo y deja fuera un producto", async ({ page }) => {
  await loginAdmin(page);
  await page.goto("/productos");
  await page.getByRole("link", { name: "Cambiar precios" }).click();
  await expect(page.getByRole("heading", { name: "Cambiar precios", level: 1 })).toBeVisible();

  await page.getByLabel("Buscar").fill(`Lote ${STAMP}`);
  await expect(page.getByTestId("precio-fila")).toHaveCount(3);

  // Regla inválida.
  await page.getByLabel("Porcentaje (usa − para bajar)").fill("0");
  await expect(page.getByText("El porcentaje no puede ser 0.")).toBeVisible();

  await page.getByLabel("Porcentaje (usa − para bajar)").fill("10");
  await page.getByLabel("Redondeo").selectOption("NUEVE");
  const row = (name: string) => page.getByTestId("precio-fila").filter({ hasText: name });
  await expect(row(NAMES.a)).toContainText("$109.00");
  await expect(row(NAMES.b)).toContainText("$149.00");
  await expect(row(NAMES.c)).toContainText("$59.00");
  await expect(page.getByTestId("precios-resumen")).toContainText("3 de 3 precios elegidos cambian (+10% · terminación en 9)");

  await page.getByRole("checkbox", { name: `Elegir ${NAMES.c} Única` }).uncheck();
  await expect(page.getByTestId("precios-resumen")).toContainText("2 de 2");
  await page.getByRole("button", { name: "Cambiar 2 precios" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Cambiar precios" }).click();
  await expect(page.getByText("2 precios cambiados.")).toBeVisible();

  expect(await priceOf("a")).toBe(109);
  expect(await priceOf("b")).toBe(149);
  expect(await priceOf("c")).toBe(50);
  const batch = await db.priceChangeBatch.findFirstOrThrow({ where: { items: { some: { variantId: ids.a } } }, include: { items: true } });
  expect(batch.description).toBe("+10% · terminación en 9");
  expect(batch.items).toHaveLength(2);
  const audit = await db.auditLog.findFirstOrThrow({ where: { entityId: batch.id, action: "catalogo.precio" } });
  expect(audit.summary).toContain("Cambio en lote (+10% · terminación en 9): 2 precios.");
  await expect(page.getByRole("listitem", { name: "Cambio +10% · terminación en 9" }).first()).toContainText("2 precios");
});

test("deshacer regresa los precios, salvo el que se cambió después", async ({ page }) => {
  // Alguien cambia la pelota a mano después del lote: deshacer no la pisa.
  await db.productVariant.update({ where: { id: ids.b }, data: { price: 160 } });
  await loginAdmin(page);
  await page.goto("/productos/precios");
  const batch = await db.priceChangeBatch.findFirstOrThrow({ where: { items: { some: { variantId: ids.a } } } });
  const item = page.getByRole("listitem", { name: "Cambio +10% · terminación en 9" }).filter({ hasText: NAMES.a });
  await item.getByRole("button", { name: "Deshacer" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Deshacer" }).click();
  await expect(page.getByText("1 precio volvió a su valor anterior; 1 se dejó porque se cambió después.")).toBeVisible();
  await expect(item).toContainText("Deshecho");
  await expect(item.getByRole("button", { name: "Deshacer" })).toHaveCount(0);

  expect(await priceOf("a")).toBe(100);
  expect(await priceOf("b")).toBe(160);
  const saved = await db.priceChangeBatch.findUniqueOrThrow({ where: { id: batch.id } });
  expect(saved.revertedAt).not.toBeNull();
});
