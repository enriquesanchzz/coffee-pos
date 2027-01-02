import { expect, test, type Page } from "@playwright/test";
import { db, loginAdmin } from "./helpers";

// Editar un producto ya creado: categoría, costo por pieza y su ficha en
// celular sin salirse de la pantalla. Y las reglas de lealtad en la portada.
const STAMP = String(Date.now() % 100000000);
const BRANCH = "branch-principal";

async function createProduct(suffix: string, unit: "PET_SHOP" | "CAFE" = "PET_SHOP") {
  const category = await db.productCategory.create({ data: { name: `Origen ${suffix} ${STAMP}`, businessUnit: unit } });
  return db.product.create({
    data: {
      name: `Shampoo ${suffix} ${STAMP}`,
      type: "REVENTA_DIRECTA",
      categoryId: category.id,
      branchProducts: { create: { branchId: BRANCH } },
      variants: { create: [{ name: "240ML", price: 90 }, { name: "450ML", price: 150 }] },
    },
    include: { variants: { orderBy: { price: "asc" } } },
  });
}

async function open(page: Page, product: { id: string; name: string }) {
  await page.goto(`/productos?producto=${product.id}`);
  await expect(page.getByRole("heading", { name: product.name })).toBeVisible();
}

test("se cambia la categoría de un producto ya creado", async ({ page }) => {
  const product = await createProduct("Cat");
  const target = await db.productCategory.create({ data: { name: `Destino ${STAMP}`, businessUnit: "PET_SHOP" } });
  const cafe = await db.productCategory.create({ data: { name: `Café ${STAMP}`, businessUnit: "CAFE" } });
  await loginAdmin(page);
  await open(page, product);
  const select = page.getByLabel("Categoría", { exact: true });
  // Con inventario de Pet Shop no se ofrece Cafetería.
  await expect(select.locator(`option[value="${cafe.id}"]`)).toHaveCount(0);
  await select.selectOption(target.id);
  await page.getByRole("button", { name: "Guardar categoría" }).click();
  await expect(page.getByText("Categoría guardada.")).toBeVisible();
  expect((await db.product.findUniqueOrThrow({ where: { id: product.id } })).categoryId).toBe(target.id);
});

test("lo de reventa de Cafetería pasa a Pet Shop y estrena inventario", async ({ page }) => {
  const product = await createProduct("Caf", "CAFE");
  const target = await db.productCategory.create({ data: { name: `Destino Pet ${STAMP}`, businessUnit: "PET_SHOP" } });
  await loginAdmin(page);
  await open(page, product);
  await page.getByLabel("Categoría", { exact: true }).selectOption(target.id);
  await page.getByRole("button", { name: "Guardar categoría" }).click();
  await expect(page.getByText("Categoría guardada.")).toBeVisible();
  const variants = await db.productVariant.findMany({ where: { productId: product.id } });
  expect(variants.every((v) => v.stockItemId)).toBe(true);
});

test("el costo por pieza se guarda y se corrige desde el producto", async ({ page }) => {
  const product = await createProduct("Costo");
  await loginAdmin(page);
  await open(page, product);
  const cost = page.getByLabel("Costo de 240ML");
  const save = page.getByRole("button", { name: "Guardar cambios" });
  await expect(cost).toHaveValue("");
  await cost.fill("42.5");
  await save.click();
  await expect(page.getByText("Variante actualizada.")).toBeVisible();
  const stored = async () => {
    const v = await db.productVariant.findUniqueOrThrow({
      where: { id: product.variants[0].id },
      include: { stockItem: { include: { suppliers: true, costHistory: true } } },
    });
    return v.stockItem!;
  };
  expect((await stored()).suppliers.map((s) => [s.cost.toNumber(), s.isSelected])).toEqual([[42.5, true]]);

  await page.reload();
  await expect(cost).toHaveValue("42.5");
  // Un costo guardado no se puede dejar vacío.
  await cost.fill("");
  await expect(save).toBeDisabled();
  await cost.fill("45");
  await save.click();
  await expect.poll(async () => (await stored()).suppliers[0].cost.toNumber()).toBe(45);
  expect((await stored()).suppliers).toHaveLength(1);
  expect((await stored()).costHistory).toHaveLength(2);
});

test.describe("en celular", () => {
  test.use({ viewport: { width: 393, height: 852 } });

  test("la ficha del producto no se sale de la pantalla", async ({ page }) => {
    const product = await createProduct("Cel");
    await loginAdmin(page);
    await open(page, product);
    await expect(page.getByLabel("Nota del estado")).toBeVisible();
    // Campos que terminan más allá del borde derecho.
    const outside = await page.evaluate(() =>
      [...document.querySelectorAll("input, select, textarea, button")]
        .filter((el) => el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().right > window.innerWidth + 1)
        .map((el) => el.id || el.getAttribute("aria-label") || el.textContent)
    );
    expect(outside).toEqual([]);
  });
});

test("la portada de la tienda muestra las reglas de lealtad vigentes", async ({ page }) => {
  const before = await db.branch.findUniqueOrThrow({ where: { id: BRANCH } });
  await db.branch.update({
    where: { id: BRANCH },
    data: {
      onlineStoreEnabled: true,
      storeLaunchAt: null,
      storeLoyaltyText: "Únete al club",
      loyaltyEarnMethodPetShop: "PORCENTAJE",
      loyaltyEarnValuePetShop: 3,
    },
  });
  const product = await createProduct("Tienda");
  try {
    await loginAdmin(page);
    await page.goto("/productos"); // crea su inventario para que salga en la tienda
    await page.goto("/tienda");
    await expect(page.getByTestId("reglas-lealtad")).toContainText("El 3% de cada compra se vuelve puntos.");
    await db.branch.update({ where: { id: BRANCH }, data: { loyaltyEarnValuePetShop: 7 } });
    await page.reload();
    await expect(page.getByTestId("reglas-lealtad")).toContainText("El 7% de cada compra se vuelve puntos.");
  } finally {
    await db.product.update({ where: { id: product.id }, data: { isActive: false } });
    await db.branch.update({
      where: { id: BRANCH },
      data: {
        onlineStoreEnabled: before.onlineStoreEnabled,
        storeLaunchAt: before.storeLaunchAt,
        storeLoyaltyText: before.storeLoyaltyText,
        loyaltyEarnMethodPetShop: before.loyaltyEarnMethodPetShop,
        loyaltyEarnValuePetShop: before.loyaltyEarnValuePetShop,
      },
    });
  }
});
