import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { DEFAULT_STOCK_LOCATION_ID } from "./constants";

// Inventario de Pet Shop (dic 2026). Cada variante de un producto de
// reventa de Pet Shop tiene su propio artículo de inventario (Ingredient,
// 1 pieza por venta — ver ProductVariant.stockItemId). Así usa todo lo que
// ya existe para insumos: Inventario, Compras (recepción con caducidad),
// conteos, ajustes, mínimos de stock y faltantes al vender; vender descuenta
// la pieza (resolveSaleItems en actions/pos.ts) y anular la regresa.

const PET_STOCK_CATEGORY = "Pet Shop";
type Db = Prisma.TransactionClient | typeof prisma;

function stockItemName(productName: string, variantName: string) {
  return `${productName} — ${variantName}`;
}

async function petCategoryId(db: Db) {
  const category = await db.ingredientCategory.upsert({
    where: { name: PET_STOCK_CATEGORY },
    update: {},
    create: { name: PET_STOCK_CATEGORY },
  });
  return category.id;
}

// Crea los artículos que falten y mantiene nombre/activo/caducidad al día
// con su producto. Idempotente y barato: se llama al guardar productos y al
// abrir Productos/Inventario (también cubre los productos de antes de este
// cambio).
export async function ensurePetStockItems(db: Db = prisma) {
  const variants = await db.productVariant.findMany({
    where: { product: { type: "REVENTA_DIRECTA", category: { businessUnit: "PET_SHOP" } } },
    include: { product: true, stockItem: true },
  });
  if (variants.length === 0) return;
  let categoryId: string | null = null;
  for (const variant of variants) {
    const name = stockItemName(variant.product.name, variant.name);
    const isActive = variant.isActive && variant.product.isActive;
    const tracksExpiration = variant.product.tracksExpiration;
    if (!variant.stockItem) {
      categoryId ??= await petCategoryId(db);
      const item = await db.ingredient.create({
        data: { name, categoryId, kind: "ATOMICO", baseUnit: "PIEZA", purchaseUnit: "PIEZA", isActive, tracksExpiration },
      });
      await db.productVariant.update({ where: { id: variant.id }, data: { stockItemId: item.id } });
    } else if (
      variant.stockItem.name !== name ||
      variant.stockItem.isActive !== isActive ||
      variant.stockItem.tracksExpiration !== tracksExpiration
    ) {
      await db.ingredient.update({ where: { id: variant.stockItem.id }, data: { name, isActive, tracksExpiration } });
    }
  }
}

export type ExpiringLot = { date: string | null; quantity: number };
export type VariantStockInfo = {
  onHand: number;
  // Lo que hay, repartido por caducidad (más próxima primero). Se asume
  // que sale primero lo que entró primero: las piezas en existencia son
  // las de las entradas más recientes.
  lots: ExpiringLot[];
};

export async function getVariantStockInfo(stockItemIds: string[]): Promise<Map<string, VariantStockInfo>> {
  const result = new Map<string, VariantStockInfo>();
  if (stockItemIds.length === 0) return result;
  const [stocks, batches] = await Promise.all([
    prisma.inventoryStock.findMany({
      where: { ingredientId: { in: stockItemIds }, stockLocationId: DEFAULT_STOCK_LOCATION_ID },
    }),
    prisma.ingredientBatch.findMany({
      where: { ingredientId: { in: stockItemIds }, stockLocationId: DEFAULT_STOCK_LOCATION_ID },
      orderBy: { receivedAt: "desc" },
    }),
  ]);
  for (const id of stockItemIds) {
    const onHand = Math.max(0, stocks.find((s) => s.ingredientId === id)?.quantity.toNumber() ?? 0);
    let remaining = onHand;
    const byDate = new Map<string | null, number>();
    for (const batch of batches.filter((b) => b.ingredientId === id)) {
      if (remaining <= 0) break;
      const take = Math.min(batch.quantity.toNumber(), remaining);
      remaining -= take;
      const key = batch.expirationDate ? batch.expirationDate.toISOString().slice(0, 10) : null;
      byDate.set(key, (byDate.get(key) ?? 0) + take);
    }
    // Existencias sin entrada registrada (p. ej. ajuste manual o conteo).
    if (remaining > 0) byDate.set(null, (byDate.get(null) ?? 0) + remaining);
    const lots = [...byDate.entries()]
      .map(([date, quantity]) => ({ date, quantity }))
      .sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999"));
    result.set(id, { onHand, lots });
  }
  return result;
}
