import { expect, test } from "@playwright/test";
import { addProduct, db, loginAdmin, loginPin, payExactCash, pickOption, PIN, stockOf } from "./helpers";
import { PUBLIC_PORT } from "../playwright.config";
import { DEFAULT_BRANCH_ID as BRANCH, DEFAULT_STOCK_LOCATION_ID as LOCATION } from "../lib/constants";

// Kits por componentes (Productos → Kits): se arman con piezas que ya se
// venden; en caja descuentan cada pieza y en la tienda apartan sus piezas.
const PUBLIC = `http://127.0.0.1:${PUBLIC_PORT}`;
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const COLLAR = `Collar Kit ${STAMP}`;
const CORREA = `Correa Kit ${STAMP}`;
const KIT = `Kit de paseo ${STAMP}`;
const PHONE = `37${STAMP}`;

let collar = { variantId: "", stockId: "" };
let correa = { variantId: "", stockId: "" };
let storeBefore = { onlineStoreEnabled: false, storePickupEnabled: false };

test.describe.configure({ mode: "serial" });

async function petProduct(categoryId: string, name: string, price: number, stock: number) {
  const product = await db.product.create({
    data: {
      name,
      categoryId,
      type: "REVENTA_DIRECTA",
      isPerishable: false,
      variants: { create: [{ name: "Única", price }] },
      branchProducts: { create: { branchId: BRANCH } },
    },
    include: { variants: true },
  });
  const stockCategory = await db.ingredientCategory.upsert({ where: { name: "Pet Shop" }, update: {}, create: { name: "Pet Shop" } });
  const item = await db.ingredient.create({
    data: { name: `${name} — Única`, categoryId: stockCategory.id, kind: "ATOMICO", baseUnit: "PIEZA", purchaseUnit: "PIEZA" },
  });
  await db.productVariant.update({ where: { id: product.variants[0].id }, data: { stockItemId: item.id } });
  await db.inventoryStock.create({ data: { ingredientId: item.id, stockLocationId: LOCATION, quantity: stock } });
  return { variantId: product.variants[0].id, stockId: item.id };
}

async function kitVariantId() {
  return (await db.productVariant.findFirstOrThrow({ where: { product: { name: KIT } } })).id;
}

test.beforeAll(async () => {
  const branch = await db.branch.findUniqueOrThrow({ where: { id: BRANCH } });
  storeBefore = { onlineStoreEnabled: branch.onlineStoreEnabled, storePickupEnabled: branch.storePickupEnabled };
  await db.branch.update({ where: { id: BRANCH }, data: { onlineStoreEnabled: true, storePickupEnabled: true } });
  const category = await db.productCategory.create({ data: { name: `Paseo Kit ${STAMP}`, businessUnit: "PET_SHOP" } });
  collar = await petProduct(category.id, COLLAR, 150, 5);
  correa = await petProduct(category.id, CORREA, 180, 2);
});

test.afterAll(async () => {
  await db.onlineOrder.updateMany({ where: { phone: PHONE, status: { in: ["NUEVO", "LISTO"] } }, data: { status: "CANCELADO" } });
  await db.product.updateMany({ where: { name: { in: [COLLAR, CORREA, KIT] } }, data: { isActive: false } });
  await db.branch.update({ where: { id: BRANCH }, data: storeBefore });
});

test("arma un kit con piezas que ya se venden", async ({ page }) => {
  await loginAdmin(page);
  await page.goto("/productos");
  await page.getByRole("button", { name: "Pet Shop" }).click();
  await page.getByRole("link", { name: "Kits" }).click();
  await expect(page.getByRole("heading", { name: "Kits" })).toBeVisible();

  await page.getByRole("button", { name: "Nuevo kit" }).click();
  const dialog = page.getByRole("dialog", { name: "Nuevo kit" });
  await dialog.getByLabel("Nombre").fill(KIT);
  await dialog.getByLabel("Categoría").selectOption({ label: `Paseo Kit ${STAMP}` });
  await dialog.getByLabel("Precio del kit").fill("400");
  await pickOption(dialog.getByRole("combobox", { name: "Agregar pieza" }), COLLAR);

  // Una sola pieza no es kit.
  await dialog.getByRole("button", { name: "Crear kit" }).click();
  await expect(dialog.getByText("Un kit lleva al menos 2 piezas.")).toBeVisible();

  await dialog.getByLabel(`Cantidad de ${COLLAR}`).fill("2");
  await pickOption(dialog.getByRole("combobox", { name: "Agregar pieza" }), CORREA);
  await expect(dialog.getByTestId("kit-preview")).toHaveText("Sueltas cuestan $480.00. El cliente ahorra $80.00 (17%).");
  await dialog.getByRole("button", { name: "Crear kit" }).click();
  await expect(page.getByText(`Kit ${KIT} creado.`)).toBeVisible();

  const row = page.getByRole("list", { name: "Kits" }).getByRole("listitem").filter({ hasText: KIT });
  await expect(row).toContainText(`2 × ${COLLAR} · ${CORREA}`);
  await expect(row).toContainText("sueltas $480.00, ahorra $80.00 (17%)");
  await expect(row).toContainText("Alcanza para 2 kits");

  const kit = await db.product.findFirstOrThrow({ where: { name: KIT }, include: { variants: { include: { kitComponents: true } } } });
  expect(kit.isKit).toBe(true);
  expect(kit.variants[0].stockItemId).toBeNull();
  expect(kit.variants[0].kitComponents.map((c) => [c.componentVariantId, c.quantity]).sort()).toEqual(
    [
      [collar.variantId, 2],
      [correa.variantId, 1],
    ].sort()
  );
  const audit = await db.auditLog.findFirstOrThrow({ where: { action: "catalogo.producto", entityId: kit.id } });
  expect(audit.summary).toBe(`Creó el kit ${KIT} ($400)`);
});

test("en caja el kit descuenta cada pieza", async ({ page }) => {
  await loginPin(page, PIN.ana);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await addProduct(page, KIT);
  await payExactCash(page);
  expect(await stockOf(collar.stockId)).toBe(3);
  expect(await stockOf(correa.stockId)).toBe(1);
  const sale = await db.sale.findFirstOrThrow({
    where: { items: { some: { productVariant: { product: { name: KIT } } } } },
    include: { items: true },
  });
  expect(sale.total.toNumber()).toBe(400);
});

test("en la tienda muestra lo que trae y el pedido aparta sus piezas", async ({ page }) => {
  await page.goto(`${PUBLIC}/tienda`);
  await page.getByRole("searchbox", { name: "Buscar productos" }).fill(KIT);
  await page.getByRole("link", { name: KIT, exact: true }).click();
  await expect(page.getByRole("heading", { name: KIT })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Este kit trae" })).toBeVisible();
  await expect(page.getByText(`2 × ${COLLAR}`)).toBeVisible();
  await page.getByRole("button", { name: "Agregar al carrito" }).click();
  await page.getByRole("link", { name: "Ver carrito" }).click();

  await expect(page.getByRole("heading", { name: "Tu carrito" })).toBeVisible();
  const pickup = page.getByRole("radio", { name: /Recoger en tienda/ });
  if (await pickup.count()) await pickup.check();
  await page.getByLabel("Tu nombre").fill(`Cliente Kit ${STAMP}`);
  await page.getByLabel("Teléfono (WhatsApp)").fill(PHONE);
  await page.getByRole("button", { name: "Revisar pedido" }).click();
  await page.getByLabel(/acepto el/).check();
  await page.getByRole("button", { name: "Hacer pedido" }).click();
  await page.waitForURL(/\/tienda\/pedido\/[a-z0-9]+$/);

  // El pedido apartó la última correa: la correa suelta y el kit se agotan.
  const order = await db.onlineOrder.findFirstOrThrow({ where: { phone: PHONE }, include: { items: true } });
  expect(order.items.map((i) => [i.productVariantId, i.quantity])).toEqual([[(await kitVariantId()), 1]]);
  const correaProduct = await db.product.findFirstOrThrow({ where: { name: CORREA } });
  await page.goto(`${PUBLIC}/tienda/producto/${correaProduct.id}`);
  await expect(page.getByRole("heading", { name: CORREA })).toBeVisible();
  await expect(page.getByRole("button", { name: "Agregar al carrito" })).toHaveCount(0);

  await loginAdmin(page);
  await page.goto("/productos/kits");
  const row = page.getByRole("list", { name: "Kits" }).getByRole("listitem").filter({ hasText: KIT });
  await expect(row).toContainText("Alcanza para 0 kits");
  await expect(row).toContainText("Sin piezas");
});
