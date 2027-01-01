import { expect, test, type Page } from "@playwright/test";
import { db, loginAdmin } from "./helpers";

// "Nueva categoría" en "Más opciones" de /productos
// (components/productos/productos-workspace.tsx): crea la categoría sin
// producto, aparece vacía en la lista y desde ahí se agrega su primer
// producto con la categoría ya elegida.
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const RAIZ = `Correas Cat ${STAMP}`;
const SUB = `Arneses Cat ${STAMP}`;
const PADRE = `Paseo Cat ${STAMP}`;
const COLLAR = `Collar Cat ${STAMP}`;

test.describe.configure({ mode: "serial" });

async function openNewCategory(page: Page) {
  await page.getByRole("button", { name: "Más opciones" }).click();
  await page.getByRole("dialog", { name: "Más opciones" }).getByRole("button", { name: "Nueva categoría" }).click();
}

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
  const nav = page.getByRole("navigation", { name: "Categorías", exact: true });
  await openNewCategory(page);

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
  await expect(nav.getByRole("button", { name: `${RAIZ} · 0`, exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Sin productos en esta categoría.")).toBeVisible();
  // Las vacías van después de las que sí tienen.
  const names = await nav.getByRole("button").allTextContents();
  expect(names.indexOf(`${RAIZ} · 0`)).toBeGreaterThan(names.indexOf(PADRE));

  const row = await db.productCategory.findUniqueOrThrow({ where: { name: RAIZ } });
  expect(row.businessUnit).toBe("PET_SHOP");
  expect(row.parentId).toBeNull();

  // Nombre repetido (sin importar mayúsculas).
  await openNewCategory(page);
  await page.getByRole("dialog", { name: "Nueva categoría" }).getByLabel("Nombre", { exact: true }).fill(RAIZ.toUpperCase());
  await page.getByRole("button", { name: "Crear categoría" }).click();
  await expect(page.getByRole("alert").filter({ hasText: `Ya existe la categoría "${RAIZ}".` })).toBeVisible();
  await page.getByRole("dialog", { name: "Nueva categoría" }).getByRole("button", { name: "Cancelar" }).click();
});

test("subcategoría: hereda lo que pide la principal y se le agrega el primer producto", async ({ page }) => {
  await loginAdmin(page);
  await page.goto("/productos");
  const nav = page.getByRole("navigation", { name: "Categorías", exact: true });
  await openNewCategory(page);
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
  // vez y conserva su producto propio.
  await expect(nav.getByRole("button", { name: PADRE, exact: true })).toHaveCount(1);
  await expect(nav.getByRole("button", { name: PADRE, exact: true })).toHaveAttribute("aria-pressed", "true");
  const subs = page.getByRole("navigation", { name: `Subcategorías de ${PADRE}` });
  await expect(subs.getByRole("button", { name: `${SUB} · 0` })).toHaveAttribute("aria-pressed", "true");
  await nav.getByRole("button", { name: PADRE, exact: true }).click();
  await expect(page.getByTestId("tarjeta-admin")).toHaveCount(1);
  await expect(page.getByTestId("tarjeta-admin")).toContainText(COLLAR);
  await subs.getByRole("button", { name: `${SUB} · 0` }).click();
  await page.getByRole("button", { name: `Agregar producto en ${SUB}` }).click();

  // Negocio y categoría ya elegidos: pide lo de la principal.
  await expect(page.getByRole("group", { name: `Subcategoría de ${PADRE}` }).getByRole("button", { name: SUB, exact: true })).toHaveAttribute(
    "aria-pressed",
    "true"
  );
  await expect(page.getByText(/Esta categoría pide: Talla · Medidas de ropa · Color\./)).toBeVisible();
});
