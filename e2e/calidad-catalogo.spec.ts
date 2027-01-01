import { expect, test } from "@playwright/test";
import { db, loginAdmin } from "./helpers";

// Calidad del catálogo (lib/catalog-quality.ts): margen negativo, sin foto
// ni descripción, agotado pero visible en la tienda y por caducar, con
// enlace directo al producto.
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const AGOTADO = `Cama Calidad ${STAMP}`;
const CARO = `Croqueta Calidad ${STAMP}`;
const BRANCH = "branch-principal";
const LOCATION = "stock-branch-principal";

let agotadoId = "";
let caroId = "";

async function petProduct(name: string, price: number, opts: { stock: number; cost?: number; expiresInDays?: number; tracks?: boolean }) {
  const category = await db.productCategory.create({ data: { name: `Calidad ${name}`, businessUnit: "PET_SHOP" } });
  const product = await db.product.create({
    data: {
      name,
      categoryId: category.id,
      type: "REVENTA_DIRECTA",
      isPerishable: false,
      tracksExpiration: opts.tracks ?? false,
      variants: { create: [{ name: "Única", price }] },
      branchProducts: { create: { branchId: BRANCH } },
    },
    include: { variants: true },
  });
  const stockCategory = await db.ingredientCategory.upsert({ where: { name: "Pet Shop" }, update: {}, create: { name: "Pet Shop" } });
  const item = await db.ingredient.create({
    data: { name, categoryId: stockCategory.id, kind: "ATOMICO", baseUnit: "PIEZA", purchaseUnit: "PIEZA" },
  });
  await db.productVariant.update({ where: { id: product.variants[0].id }, data: { stockItemId: item.id } });
  await db.inventoryStock.create({ data: { ingredientId: item.id, stockLocationId: LOCATION, quantity: opts.stock } });
  if (opts.cost !== undefined) {
    const supplier = await db.supplier.create({ data: { name: `Proveedor ${name}` } });
    await db.ingredientSupplier.create({
      data: { ingredientId: item.id, supplierId: supplier.id, cost: opts.cost, costUnit: "PIEZA", isSelected: true },
    });
  }
  if (opts.expiresInDays !== undefined) {
    await db.ingredientBatch.create({
      data: {
        ingredientId: item.id,
        stockLocationId: LOCATION,
        quantity: opts.stock,
        unit: "PIEZA",
        expirationDate: new Date(Date.now() + opts.expiresInDays * 86_400_000),
      },
    });
  }
  return product.id;
}

test.beforeAll(async () => {
  agotadoId = await petProduct(AGOTADO, 450, { stock: 0, cost: 200 });
  caroId = await petProduct(CARO, 90, { stock: 4, cost: 95, expiresInDays: 5, tracks: true });
  // Con foto y descripción: solo cuentan su margen y su caducidad.
  await db.product.update({
    where: { id: caroId },
    data: { imageUrl: "/media/prueba.webp", onlineDescription: "Croqueta para cachorro de raza pequeña, bolsa de 2 kg." },
  });
});

test("muestra los pendientes y abre el producto", async ({ page }) => {
  await loginAdmin(page);
  await page.goto("/productos");
  const notice = page.getByTestId("aviso-calidad");
  await expect(notice).toContainText(/A (1 producto le|\d+ productos les) falta algún dato\./);
  await notice.getByRole("link", { name: "Revisar" }).click();
  await expect(page.getByRole("heading", { name: "Calidad del catálogo" })).toBeVisible();

  await expect(page.getByTestId("calidad-margen-negativo")).toContainText(CARO);
  await expect(page.getByTestId("calidad-margen-negativo")).toContainText("costo $95.00");
  await expect(page.getByTestId("calidad-por-caducar")).toContainText(CARO);
  await expect(page.getByTestId("calidad-por-caducar")).toContainText("4 piezas");
  await expect(page.getByTestId("calidad-agotado-visible")).toContainText(AGOTADO);
  await expect(page.getByTestId("calidad-sin-foto")).toContainText(AGOTADO);
  await expect(page.getByTestId("calidad-sin-descripcion")).toContainText(AGOTADO);
  await expect(page.getByTestId("calidad-sin-foto").getByRole("link", { name: new RegExp(AGOTADO) })).toHaveAttribute(
    "href",
    `/productos?producto=${agotadoId}`
  );
  // El que tiene foto, descripción y existencia no sale ahí.
  await expect(page.getByTestId("calidad-sin-foto")).not.toContainText(CARO);
  await expect(page.getByTestId("calidad-agotado-visible")).not.toContainText(CARO);
  // Margen sano (450 vs 200): no aparece por margen.
  const bajos = page.getByTestId("calidad-margen-bajo");
  if (await bajos.count()) await expect(bajos).not.toContainText(AGOTADO);

  await page.getByTestId("calidad-margen-negativo").getByRole("link", { name: new RegExp(CARO) }).click();
  await expect(page).toHaveURL(new RegExp(`/productos\\?producto=${caroId}`));
  await expect(page.getByRole("heading", { name: CARO, level: 1 })).toBeVisible();
});

test("arreglado, deja de aparecer", async ({ page }) => {
  await db.productVariant.updateMany({ where: { productId: caroId }, data: { price: 150 } });
  await loginAdmin(page);
  await page.goto("/productos/calidad");
  await expect(page.getByRole("heading", { name: "Calidad del catálogo" })).toBeVisible();
  const negativos = page.getByTestId("calidad-margen-negativo");
  if (await negativos.count()) await expect(negativos).not.toContainText(CARO);
  // 150 vs 95: margen 36.7%, ya no es bajo.
  const bajos = page.getByTestId("calidad-margen-bajo");
  if (await bajos.count()) await expect(bajos).not.toContainText(CARO);
});
