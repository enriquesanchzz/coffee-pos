import { expect, test, type Page } from "@playwright/test";
import { db, loginAdmin } from "./helpers";

// Cancelar el alta de un producto, eliminar uno sin ventas (con su
// inventario de Pet Shop) y archivar/reactivar uno con historial.
const STAMP = String(Date.now() % 100000000);

async function petCategory() {
  return (
    (await db.productCategory.findFirst({ where: { businessUnit: "PET_SHOP", parentId: null } })) ??
    (await db.productCategory.create({ data: { name: `Pet Borrar ${STAMP}`, businessUnit: "PET_SHOP" } }))
  );
}

async function openPetProduct(page: Page, name: string, inactive = false) {
  await page.goto("/productos");
  if (inactive) await page.getByLabel("Mostrar inactivos").check();
  await page.getByRole("button", { name: "Pet Shop", exact: true }).click();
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

test("eliminar un producto sin ventas lo borra con sus existencias", async ({ page }) => {
  const name = `Hueso Borrar ${STAMP}`;
  const category = await petCategory();
  await loginAdmin(page);
  await page.goto("/productos");
  await page.getByRole("button", { name: "+ Nuevo producto" }).click();
  await page.getByRole("button", { name: /Reventa directa/ }).click();
  await page.getByLabel("Nombre", { exact: true }).fill(name);
  await page.locator("#product-category").selectOption(category.id);
  await page.getByLabel("Precio", { exact: true }).fill("45");
  await page.getByLabel("Existencias iniciales").fill("4");
  await page.getByRole("button", { name: "Crear producto" }).click();
  await expect.poll(async () => (await db.product.findFirst({ where: { name } }))?.id ?? null).not.toBeNull();
  const product = await db.product.findFirstOrThrow({ where: { name }, include: { variants: true } });
  const stockItemId = product.variants[0].stockItemId!;
  expect(stockItemId).toBeTruthy();

  await openPetProduct(page, name);
  await page.getByRole("button", { name: "Eliminar producto" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Eliminar", exact: true }).click();
  await expect(page.getByText(`${name} eliminado.`)).toBeVisible();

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
