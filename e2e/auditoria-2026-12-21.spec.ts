import { expect, test } from "@playwright/test";
import { addProduct, db, loginPin, payExactCash, PIN } from "./helpers";
import { PUBLIC_PORT } from "../playwright.config";
import { DEFAULT_BRANCH_ID as BRANCH, DEFAULT_STOCK_LOCATION_ID as LOCATION } from "../lib/constants";

// Auditoría del sistema 21/12/2026 (docs/auditoria-2026-12-21.md):
// - A1: en caja no se vende una pieza apartada por un pedido en línea.
// - A2: el pedido se cobra al precio con el que se pidió si después subió.
// - M1: el servidor no cobra una variante que ya se dio de baja.
const PUBLIC = `http://127.0.0.1:${PUBLIC_PORT}`;
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const ARNES = `Arnés Auditoría ${STAMP}`;
const BANDANA = `Bandana Auditoría ${STAMP}`;

let storeWasOpen = false;
let arnesVariantId = "";
let arnesStockId = "";
let bandanaVariantId = "";
let orderId = "";

test.describe.configure({ mode: "serial" });

async function petProduct(name: string, price: number, stock: number) {
  const category = await db.productCategory.upsert({
    where: { name: `Auditoría 21-12 ${STAMP}` },
    update: {},
    create: { name: `Auditoría 21-12 ${STAMP}`, businessUnit: "PET_SHOP" },
  });
  const product = await db.product.create({
    data: {
      name,
      categoryId: category.id,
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
  const variant = product.variants[0];
  await db.productVariant.update({ where: { id: variant.id }, data: { stockItemId: item.id } });
  await db.inventoryStock.create({ data: { ingredientId: item.id, stockLocationId: LOCATION, quantity: stock } });
  return { variantId: variant.id, stockId: item.id };
}

test.beforeAll(async () => {
  const branch = await db.branch.findUniqueOrThrow({ where: { id: BRANCH } });
  storeWasOpen = branch.onlineStoreEnabled;
  await db.branch.update({ where: { id: BRANCH }, data: { onlineStoreEnabled: true, storePickupEnabled: true } });
  ({ variantId: arnesVariantId, stockId: arnesStockId } = await petProduct(ARNES, 100, 1));
  ({ variantId: bandanaVariantId } = await petProduct(BANDANA, 80, 2));
});

test.afterAll(async () => {
  await db.branch.update({ where: { id: BRANCH }, data: { onlineStoreEnabled: storeWasOpen } });
  if (orderId) {
    await db.onlineOrder.updateMany({
      where: { id: orderId, status: { in: ["NUEVO", "LISTO"] } },
      data: { status: "CANCELADO", cancelReason: "e2e", closedAt: new Date() },
    });
  }
});

test("A1: la última pieza apartada por un pedido en línea no se vende en mostrador", async ({ page, request }) => {
  const res = await request.post(`${PUBLIC}/api/tienda/pedido`, {
    data: {
      items: [{ variantId: arnesVariantId, quantity: 1 }],
      fulfillment: "RECOGER",
      name: `Cliente Auditoría ${STAMP}`,
      phone: `35${STAMP}`,
      privacyAccepted: true,
    },
  });
  expect(res.status()).toBe(200);
  const order = await db.onlineOrder.findFirstOrThrow({ where: { phone: `35${STAMP}` } });
  orderId = order.id;

  await loginPin(page, PIN.ana);
  await addProduct(page, ARNES);
  await page.getByRole("button", { name: "Cobrar", exact: true }).click();
  await expect(page.getByText(`${ARNES} (ya no hay; 1 apartada para pedidos en línea)`)).toBeVisible();
  await page.getByRole("button", { name: "Exacto" }).click();
  await expect(page.getByRole("button", { name: "No se puede cobrar" })).toBeDisabled();
  const stock = await db.inventoryStock.findFirstOrThrow({ where: { ingredientId: arnesStockId } });
  expect(stock.quantity.toNumber()).toBe(1);
});

test("A2: el pedido se cobra al precio con el que se pidió aunque después subió", async ({ page }) => {
  await db.productVariant.update({ where: { id: arnesVariantId }, data: { price: 130 } });
  await loginPin(page, PIN.ana);
  // El carrito de la prueba anterior se guarda en el navegador: se vacía.
  await page.evaluate(() => localStorage.clear());
  await page.goto(`/pos?pedido=${orderId}`);
  await expect(page.getByText(`Pedido ${(await db.onlineOrder.findUniqueOrThrow({ where: { id: orderId } })).folio}`).first()).toBeVisible();
  await payExactCash(page);

  const closed = await db.onlineOrder.findUniqueOrThrow({ where: { id: orderId }, include: { sale: true } });
  expect(closed.status).toBe("ENTREGADO");
  expect(closed.sale?.total.toNumber()).toBe(100);
  const stock = await db.inventoryStock.findFirstOrThrow({ where: { ingredientId: arnesStockId } });
  expect(stock.quantity.toNumber()).toBe(0);
});

test("M1: una variante dada de baja con la cuenta abierta no se cobra", async ({ page }) => {
  await loginPin(page, PIN.ana);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await addProduct(page, BANDANA);
  await db.productVariant.update({ where: { id: bandanaVariantId }, data: { isActive: false } });
  await page.getByRole("button", { name: "Cobrar", exact: true }).click();
  const before = await db.sale.count({ where: { items: { some: { productVariantId: bandanaVariantId } } } });
  // El servidor rechaza la cuenta al calcularla y el cobro lo dice (antes se
  // quedaba en "Calculando…").
  await expect(page.getByText(`${BANDANA} (Única) ya no está a la venta`).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "No se puede cobrar" })).toBeDisabled();
  expect(await db.sale.count({ where: { items: { some: { productVariantId: bandanaVariantId } } } })).toBe(before);
});
