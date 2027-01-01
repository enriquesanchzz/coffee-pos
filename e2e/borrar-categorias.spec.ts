import { expect, test } from "@playwright/test";
import { db, loginAdmin } from "./helpers";

// Editar y borrar categorías y subcategorías en Productos, también las
// vacías y las principales sin productos propios.
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const PADRE = `Camas Cat ${STAMP}`;
const SUB_LLENA = `Camas grandes ${STAMP}`;
const SUB_VACIA = `Cojines ${STAMP}`;
const DESTINO = `Descanso Cat ${STAMP}`;
const PRODUCTO = `Cama ortopédica ${STAMP}`;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const padre = await db.productCategory.create({ data: { name: PADRE, businessUnit: "PET_SHOP" } });
  const llena = await db.productCategory.create({ data: { name: SUB_LLENA, businessUnit: "PET_SHOP", parentId: padre.id } });
  await db.productCategory.create({ data: { name: SUB_VACIA, businessUnit: "PET_SHOP", parentId: padre.id } });
  await db.productCategory.create({ data: { name: DESTINO, businessUnit: "PET_SHOP" } });
  await db.product.create({
    data: {
      name: PRODUCTO,
      categoryId: llena.id,
      type: "REVENTA_DIRECTA",
      variants: { create: { name: "Única", price: 500 } },
      branchProducts: { create: { branchId: "branch-principal" } },
    },
  });
});

test.afterAll(async () => {
  await db.product.updateMany({ where: { name: PRODUCTO }, data: { isActive: false } });
});

async function openPetShop(page: import("@playwright/test").Page) {
  await page.goto("/productos");
  return page.getByRole("navigation", { name: "Categorías", exact: true });
}

// Más opciones → Editar categorías → la que se pide.
async function editCategory(page: import("@playwright/test").Page, name: string) {
  await page.getByRole("button", { name: "Más opciones" }).click();
  await page.getByRole("button", { name: "Editar categorías" }).click();
  await page.getByRole("button", { name: `Editar categoría ${name}`, exact: true }).click();
}

test("la principal sin productos propios y sus subcategorías se editan; las vacías se ven", async ({ page }) => {
  await loginAdmin(page);
  const nav = await openPetShop(page);
  await nav.getByRole("button", { name: PADRE, exact: true }).click();
  // La subcategoría vacía también sale, marcada.
  const subs = page.getByRole("navigation", { name: `Subcategorías de ${PADRE}` });
  await expect(subs.getByRole("button")).toHaveText([SUB_LLENA, `${SUB_VACIA} · 0`]);

  // Principal sin productos propios: se edita; no puede ir dentro de otra ni borrarse con hijas.
  await editCategory(page, PADRE);
  const dialog = page.getByRole("dialog", { name: "Editar categoría" });
  await expect(dialog.getByText("Tiene 2 subcategorías, así que es una categoría principal.")).toBeVisible();
  await expect(dialog.getByLabel("Categoría padre (opcional)")).toHaveCount(0);
  await expect(dialog.getByText("Para borrarla, primero borra o mueve sus subcategorías.")).toBeVisible();
  await dialog.getByRole("button", { name: "Cancelar" }).click();

  // Subcategoría: se renombra.
  await editCategory(page, `${SUB_VACIA}`);
  await dialog.getByLabel("Nombre", { exact: true }).fill(`${SUB_VACIA} y almohadas`);
  await dialog.getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByText("Categoría actualizada.")).toBeVisible();
  await expect.poll(async () => (await db.productCategory.findFirst({ where: { name: `${SUB_VACIA} y almohadas` } }))?.id ?? null).not.toBeNull();
});

test("borrar: la vacía directo, la que tiene productos los pasa a otra, y al final la principal", async ({ page }) => {
  await loginAdmin(page);
  const nav = await openPetShop(page);
  await nav.getByRole("button", { name: PADRE, exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Editar categoría" });

  await editCategory(page, `${SUB_VACIA} y almohadas`);
  await dialog.getByRole("button", { name: "Borrar categoría" }).click();
  await expect(dialog.getByText(`¿Borrar ${SUB_VACIA} y almohadas? No tiene productos.`)).toBeVisible();
  await dialog.getByRole("button", { name: "Sí, borrar" }).click();
  await expect(page.getByText(`Categoría ${SUB_VACIA} y almohadas borrada.`)).toBeVisible();
  expect(await db.productCategory.count({ where: { name: { startsWith: SUB_VACIA } } })).toBe(0);

  await nav.getByRole("button", { name: PADRE, exact: true }).click();
  await editCategory(page, `${SUB_LLENA}`);
  await dialog.getByRole("button", { name: "Borrar categoría" }).click();
  await expect(dialog.getByRole("button", { name: "Sí, borrar" })).toBeDisabled();
  await dialog.getByLabel("Tiene 1 producto. ¿A qué categoría pasa?").selectOption({ label: DESTINO });
  await dialog.getByRole("button", { name: "Sí, borrar" }).click();
  await expect(page.getByText(`Categoría ${SUB_LLENA} borrada.`)).toBeVisible();
  const product = await db.product.findFirstOrThrow({ where: { name: PRODUCTO }, include: { category: true } });
  expect(product.category.name).toBe(DESTINO);
  expect(await db.productCategory.count({ where: { name: SUB_LLENA } })).toBe(0);

  // Ya sin subcategorías, la principal se borra.
  await editCategory(page, PADRE);
  await dialog.getByRole("button", { name: "Borrar categoría" }).click();
  await dialog.getByRole("button", { name: "Sí, borrar" }).click();
  await expect(page.getByText(`Categoría ${PADRE} borrada.`)).toBeVisible();
  expect(await db.productCategory.count({ where: { name: PADRE } })).toBe(0);
  await expect(nav.getByRole("button", { name: PADRE, exact: true })).toHaveCount(0);
});
