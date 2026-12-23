import { expect, test } from "@playwright/test";
import { db } from "./helpers";
import { PUBLIC_PORT } from "../playwright.config";

// Venta complementaria (lib/complements.ts): "Combínalo con" en el producto
// y "Agrega a tu pedido" en el carrito, a partir de lo que se compra junto.
const PUBLIC = `http://127.0.0.1:${PUBLIC_PORT}`;
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const BRANCH = "branch-principal";
const LOCATION = "stock-branch-principal";
const name = (n: string) => `${n} Combo ${STAMP}`;

const products: Record<string, { id: string; variantId: string }> = {};
let storeBefore = false;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  storeBefore = (await db.branch.findUniqueOrThrow({ where: { id: BRANCH } })).onlineStoreEnabled;
  await db.branch.update({ where: { id: BRANCH }, data: { onlineStoreEnabled: true, storePickupEnabled: true } });
  const category = await db.productCategory.create({ data: { name: `Comida Combo ${STAMP}`, businessUnit: "PET_SHOP" } });
  const accessories = await db.productCategory.create({ data: { name: `Accesorios Combo ${STAMP}`, businessUnit: "PET_SHOP" } });
  const stockCategory = await db.ingredientCategory.upsert({ where: { name: "Pet Shop" }, update: {}, create: { name: "Pet Shop" } });
  const make = async (key: string, categoryId: string, stock: number) => {
    const product = await db.product.create({
      data: {
        name: name(key),
        categoryId,
        type: "REVENTA_DIRECTA",
        isPerishable: false,
        variants: { create: { name: "Única", price: 100 } },
        branchProducts: { create: { branchId: BRANCH } },
      },
      include: { variants: true },
    });
    const item = await db.ingredient.create({
      data: { name: `${name(key)} — Única`, categoryId: stockCategory.id, kind: "ATOMICO", baseUnit: "PIEZA", purchaseUnit: "PIEZA" },
    });
    await db.productVariant.update({ where: { id: product.variants[0].id }, data: { stockItemId: item.id } });
    await db.inventoryStock.create({ data: { ingredientId: item.id, stockLocationId: LOCATION, quantity: stock } });
    products[key] = { id: product.id, variantId: product.variants[0].id };
  };
  await make("Croquetas", category.id, 10);
  await make("Plato", accessories.id, 10);
  await make("Premio", category.id, 10);
  await make("Correa", accessories.id, 0); // agotada: nunca se sugiere

  // Se compran juntos: croquetas + plato (3 veces), croquetas + correa (3 veces).
  const shift = await db.shift.findFirstOrThrow({ orderBy: { openedAt: "desc" } });
  for (const other of ["Plato", "Plato", "Plato", "Correa", "Correa", "Correa"]) {
    await db.sale.create({
      data: {
        branchId: BRANCH,
        shiftId: shift.id,
        employeeId: shift.cashierId,
        status: "COMPLETADA",
        subtotal: 200,
        total: 200,
        items: {
          create: [
            { productVariantId: products.Croquetas.variantId, quantity: 1, unitPrice: 100, lineTotal: 100 },
            { productVariantId: products[other].variantId, quantity: 1, unitPrice: 100, lineTotal: 100 },
          ],
        },
      },
    });
  }
  // Premio se vende solo (cuenta como "lo más vendido" de su categoría).
  await db.sale.create({
    data: {
      branchId: BRANCH,
      shiftId: shift.id,
      employeeId: shift.cashierId,
      status: "COMPLETADA",
      subtotal: 100,
      total: 100,
      items: { create: { productVariantId: products.Premio.variantId, quantity: 1, unitPrice: 100, lineTotal: 100 } },
    },
  });
});

test.afterAll(async () => {
  await db.branch.update({ where: { id: BRANCH }, data: { onlineStoreEnabled: storeBefore } });
});

test("el producto sugiere lo que se compra junto, sin agotados", async ({ page }) => {
  await page.goto(`${PUBLIC}/tienda/producto/${products.Croquetas.id}`);
  const row = page.getByTestId("combinalo-con");
  await expect(row.getByRole("heading", { name: "Combínalo con" })).toBeVisible();
  const cards = row.getByTestId("tarjeta-producto");
  await expect(cards.first()).toContainText(name("Plato"));
  await expect(row).toContainText(name("Premio"));
  await expect(row).not.toContainText(name("Correa"));
  await expect(row).not.toContainText(name("Croquetas"));
});

test("el carrito sugiere complementos y se agregan con un clic", async ({ page }) => {
  await page.goto(`${PUBLIC}/tienda/producto/${products.Croquetas.id}`);
  await page.getByRole("button", { name: "Agregar al carrito", exact: true }).click();
  await page.getByRole("link", { name: "Ver carrito" }).click();
  const row = page.getByTestId("agrega-a-tu-pedido");
  await expect(row.getByRole("heading", { name: "Agrega a tu pedido" })).toBeVisible();
  const plato = row.getByTestId("tarjeta-producto").filter({ hasText: name("Plato") });
  await plato.getByRole("button", { name: /Agregar/ }).click();
  // Ya en el carrito: sale de las sugerencias y aparece en el pedido.
  await expect(row.getByTestId("tarjeta-producto").filter({ hasText: name("Plato") })).toHaveCount(0);
  await expect(page.getByText(name("Plato")).first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => localStorage.getItem("pata-de-perro-carrito") ?? "")).toContain(products.Plato.variantId);
});
