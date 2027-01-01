import { expect, test, type Page } from "@playwright/test";
import { addTestPhoto, db, loginAdmin, startNewProduct } from "./helpers";

// Cancelar el alta de un producto, eliminar uno sin ventas (con su
// inventario de Pet Shop) y archivar/reactivar uno con historial.
const STAMP = String(Date.now() % 100000000);

// Categoría propia sin características (solo nombre, precio y existencias).
async function petCategory() {
  const name = `Pet Borrar ${STAMP}`;
  return (
    (await db.productCategory.findUnique({ where: { name } })) ??
    (await db.productCategory.create({ data: { name, businessUnit: "PET_SHOP" } }))
  );
}

async function openPetProduct(page: Page, name: string, inactive = false) {
  await page.goto("/productos");
  if (inactive) {
    await page.getByRole("button", { name: "Más opciones" }).click();
    await page.getByRole("switch", { name: "Mostrar inactivos" }).click();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "Con inactivos" })).toBeVisible();
  }
  await page.getByLabel("Buscar producto").fill(name);
  await page.getByText(name).first().click();
  await expect(page.getByRole("heading", { name })).toBeVisible();
}

test("el alta de un producto se puede cancelar o regresar", async ({ page }) => {
  await loginAdmin(page);
  await page.goto("/productos");
  await page.getByRole("button", { name: "+ Nuevo producto" }).click();
  await expect(page.getByRole("heading", { name: "Nuevo producto" })).toBeVisible();
  await page.getByRole("button", { name: "Cancelar" }).click();
  await expect(page.getByRole("heading", { name: "Nuevo producto" })).toHaveCount(0);
  await expect(page.getByLabel("Buscar producto")).toBeVisible();

  await page.getByRole("button", { name: "+ Nuevo producto" }).click();
  await page.getByRole("button", { name: "Productos", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Nuevo producto" })).toHaveCount(0);
});

test("eliminar un producto sin ventas lo manda a la papelera; borrarlo para siempre quita sus existencias", async ({ page }) => {
  const name = `Hueso Borrar ${STAMP}`;
  const category = await petCategory();
  await loginAdmin(page);
  await startNewProduct(page, "Pet Shop", category.name);
  await page.getByLabel("Nombre", { exact: true }).fill(name);
  await addTestPhoto(page);
  await page.getByLabel("Costo", { exact: true }).fill("20");
  await page.getByLabel("Precio", { exact: true }).fill("45");
  await page.getByLabel("Piezas").fill("4");
  await page.getByRole("button", { name: "Crear producto" }).click();
  await expect.poll(async () => (await db.product.findFirst({ where: { name } }))?.id ?? null).not.toBeNull();
  const product = await db.product.findFirstOrThrow({ where: { name }, include: { variants: true } });
  const stockItemId = product.variants[0].stockItemId!;
  expect(stockItemId).toBeTruthy();

  await openPetProduct(page, name);
  await page.getByRole("button", { name: "Eliminar producto" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Eliminar", exact: true }).click();
  await expect(page.getByText(`${name} se mandó a la papelera (30 días para recuperarlo).`)).toBeVisible();
  // En la papelera: sigue existiendo, oculto e inactivo.
  const trashed = await db.product.findUniqueOrThrow({ where: { id: product.id } });
  expect(trashed.deletedAt).not.toBeNull();
  expect(trashed.isActive).toBe(false);

  await page.goto("/administracion/papelera");
  await page.getByRole("button", { name: `Borrar para siempre ${name}` }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Borrar para siempre" }).click();
  await expect(page.getByText(`${name} se borró para siempre.`)).toBeVisible();

  expect(await db.product.findUnique({ where: { id: product.id } })).toBeNull();
  expect(await db.productVariant.count({ where: { productId: product.id } })).toBe(0);
  expect(await db.ingredient.findUnique({ where: { id: stockItemId } })).toBeNull();
  expect(await db.inventoryMovement.count({ where: { ingredientId: stockItemId } })).toBe(0);
});

test("con historial se archiva y se puede reactivar", async ({ page }) => {
  const name = `Correa Archivar ${STAMP}`;
  const category = await petCategory();
  const product = await db.product.create({
    data: {
      name,
      categoryId: category.id,
      type: "REVENTA_DIRECTA",
      isPerishable: false,
      variants: { create: { name: "Única", price: 120 } },
      branchProducts: { create: { branchId: "branch-principal" } },
    },
    include: { variants: true },
  });
  // Una promoción que la usa: no se puede borrar sin perder ese registro.
  const promo = await db.promotion.create({
    data: { name: `Promo ${STAMP}`, category: "DIA_TEMATICO", variants: { create: { productVariantId: product.variants[0].id } } },
  });
  try {
    await loginAdmin(page);
    await openPetProduct(page, name);
    await page.getByRole("button", { name: "Eliminar producto" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Eliminar", exact: true }).click();
    await expect(page.getByText(/se archivó/)).toBeVisible();
    const archived = await db.product.findUniqueOrThrow({ where: { id: product.id } });
    expect(archived.isActive).toBe(false);
    expect(archived.showOnline).toBe(false);

    await openPetProduct(page, name, true);
    await expect(page.getByText("Producto archivado")).toBeVisible();
    await page.getByRole("button", { name: "Reactivar producto" }).click();
    await expect.poll(async () => (await db.product.findUniqueOrThrow({ where: { id: product.id } })).isActive).toBe(true);
  } finally {
    await db.promotion.delete({ where: { id: promo.id } });
  }
});
