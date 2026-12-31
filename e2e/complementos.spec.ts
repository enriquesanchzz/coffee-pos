import { expect, test } from "@playwright/test";
import { db, addFromProduct } from "./helpers";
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

test("el producto sugiere lo que se compra junto y agrega los dos", async ({ page }) => {
  await page.goto(`${PUBLIC}/tienda/producto/${products.Croquetas.id}`);
  const pair = page.getByTestId("los-dos");
  // Lo que más se compra junto; nunca lo agotado ni el mismo producto.
  await expect(pair).toContainText(name("Plato"));
  await expect(pair).not.toContainText(name("Correa"));
  await expect(pair).not.toContainText(name("Croquetas"));
  // La suma de los dos precios, sin descuento.
  await pair.getByRole("button", { name: "Agregar los dos · $200" }).click();
  const cart = page.getByRole("dialog", { name: "Tu carrito" });
  await expect(cart.getByRole("list", { name: "Productos en tu carrito" }).getByRole("listitem")).toHaveCount(2);
  await expect(cart).toContainText(name("Plato"));
});

test("el carrito sugiere un complemento y se agrega con un clic", async ({ page }) => {
  await page.goto(`${PUBLIC}/tienda/producto/${products.Croquetas.id}`);
  await addFromProduct(page);
  await page.goto(`${PUBLIC}/tienda/carrito`);
  const suggestion = page.getByTestId("sugerencia-carrito");
  await expect(suggestion).toHaveCount(1);
  await suggestion.getByRole("button", { name: `Agregar ${name("Plato")}` }).click();
  // Ya en el carrito: pasa a la lista y no se ofrece otra cosa.
  await expect(page.getByRole("list", { name: "Productos en tu carrito" })).toContainText(name("Plato"));
  await expect(suggestion).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("pata-de-perro-carrito") ?? "")).toContain(products.Plato.variantId);
});
