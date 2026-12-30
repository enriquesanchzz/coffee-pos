import { expect, test } from "@playwright/test";
import { db, loginAdmin } from "./helpers";

// "+ Nueva categoría" en la lista de categorías de /productos
// (components/productos/productos-workspace.tsx): crea la categoría sin
// producto, aparece vacía en la lista y desde ahí se agrega su primer
// producto con la categoría ya elegida.
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const RAIZ = `Correas Cat ${STAMP}`;
const SUB = `Arneses Cat ${STAMP}`;
const PADRE = `Paseo Cat ${STAMP}`;
const COLLAR = `Collar Cat ${STAMP}`;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const padre = await db.productCategory.create({ data: { name: PADRE, businessUnit: "PET_SHOP", traits: ["TALLA", "MEDIDAS", "COLOR"] } });
  // La principal ya tiene un producto propio (como Juguetes en la tienda).
  await db.product.create({
    data: { name: COLLAR, categoryId: padre.id, type: "REVENTA_DIRECTA", variants: { create: { name: "Única", price: 150 } } },
  });
});

// Que no queden pastillas vacías de esta corrida en las otras pruebas.
test.afterAll(async () => {
  await db.productVariant.deleteMany({ where: { product: { name: COLLAR } } });
  await db.product.deleteMany({ where: { name: COLLAR } });
  await db.productCategory.deleteMany({ where: { name: { in: [SUB, RAIZ] } } });
  await db.productCategory.deleteMany({ where: { name: PADRE } });
});

test("crea una categoría principal vacía en el negocio que se está viendo", async ({ page }) => {
  await loginAdmin(page);
  await page.goto("/productos");
  await page.getByRole("group", { name: "Negocio" }).getByRole("button", { name: "Pet Shop", exact: true }).click();
  const nav = page.getByRole("navigation", { name: "Categorías" });
  await nav.getByRole("button", { name: "Nueva categoría" }).click();

  const dialog = page.getByRole("dialog", { name: "Nueva categoría" });
  await expect(dialog.getByRole("button", { name: "Crear categoría" })).toBeDisabled();
  await dialog.getByLabel("Nombre", { exact: true }).fill(RAIZ);
  // Solo las principales de Pet Shop como padre.
  const parents = dialog.getByLabel("Categoría padre (opcional)");
  await expect(parents.locator("option", { hasText: PADRE })).toHaveCount(1);
  await expect(parents.locator("option", { hasText: "Café caliente" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Crear categoría" }).click();
  await expect(page.getByText("Categoría creada.")).toBeVisible();
  await expect(dialog).toHaveCount(0);

  // Aparece y queda abierta aunque no tenga productos.
  await expect(nav.getByRole("button", { name: RAIZ, exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Sin productos en esta categoría.")).toBeVisible();

  const row = await db.productCategory.findUniqueOrThrow({ where: { name: RAIZ } });
  expect(row.businessUnit).toBe("PET_SHOP");
  expect(row.parentId).toBeNull();

  // Nombre repetido (sin importar mayúsculas).
  await nav.getByRole("button", { name: "Nueva categoría" }).click();
  await page.getByRole("dialog", { name: "Nueva categoría" }).getByLabel("Nombre", { exact: true }).fill(RAIZ.toUpperCase());
  await page.getByRole("button", { name: "Crear categoría" }).click();
  await expect(page.getByRole("alert").filter({ hasText: `Ya existe la categoría "${RAIZ}".` })).toBeVisible();
  await page.getByRole("dialog", { name: "Nueva categoría" }).getByRole("button", { name: "Cancelar" }).click();
});

test("subcategoría: hereda lo que pide la principal y se le agrega el primer producto", async ({ page }) => {
  await loginAdmin(page);
  await page.goto("/productos");
  await page.getByRole("group", { name: "Negocio" }).getByRole("button", { name: "Pet Shop", exact: true }).click();
  const nav = page.getByRole("navigation", { name: "Categorías" });
  await nav.getByRole("button", { name: "Nueva categoría" }).click();
  const dialog = page.getByRole("dialog", { name: "Nueva categoría" });
  await dialog.getByLabel("Nombre", { exact: true }).fill(SUB);
  await dialog.getByLabel("Categoría padre (opcional)").selectOption({ label: PADRE });
  await expect(dialog.getByText(`Al dar de alta un producto, pide lo mismo que ${PADRE}`)).toBeVisible();
  await dialog.getByRole("button", { name: "Crear categoría" }).click();
  await expect(page.getByText("Categoría creada.")).toBeVisible();

  const row = await db.productCategory.findUniqueOrThrow({ where: { name: SUB }, include: { parent: true } });
  expect(row.parent?.name).toBe(PADRE);
  expect(row.inheritTraits).toBe(true);
  expect(row.businessUnit).toBe("PET_SHOP");

  // Se abre la subcategoría nueva dentro de su principal, que sale una sola
  // vez y conserva su producto propio debajo de las subcategorías.
  await expect(nav.getByRole("button", { name: PADRE, exact: true })).toHaveCount(1);
  await expect(nav.getByRole("button", { name: PADRE, exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: `Volver a ${PADRE}` }).click();
  await expect(page.getByRole("region", { name: `Productos de ${PADRE}` }).getByText(COLLAR)).toBeVisible();
  await expect(nav.getByRole("button", { name: `Editar categoría ${PADRE}` })).toBeVisible();
  await page.getByText(SUB, { exact: true }).click();
  await page.getByRole("button", { name: `Agregar producto en ${SUB}` }).click();

  // Negocio y categoría ya elegidos: pide lo de la principal.
  await expect(page.getByRole("group", { name: `Subcategoría de ${PADRE}` }).getByRole("button", { name: SUB, exact: true })).toHaveAttribute(
    "aria-pressed",
    "true"
  );
  await expect(page.getByText(/Esta categoría pide: Talla · Medidas de ropa · Color\./)).toBeVisible();
});
