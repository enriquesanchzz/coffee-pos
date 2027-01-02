import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { DEFAULT_BRANCH_ID, DEFAULT_STOCK_LOCATION_ID } from "./constants";
import { cleanLotNumber } from "./stock-item-settings-shared";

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
    // Los kits no tienen inventario propio (descuentan sus piezas).
    where: { product: { type: "REVENTA_DIRECTA", isKit: false, category: { businessUnit: "PET_SHOP" } } },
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

export type ExpiringLot = { date: string | null; quantity: number; lotNumber?: string | null };
export type VariantStockInfo = {
  onHand: number;
  // Lo que hay, repartido por caducidad (más próxima primero). Se asume
  // que sale primero lo que entró primero: las piezas en existencia son
  // las de las entradas más recientes.
  lots: ExpiringLot[];
  // Alerta de stock bajo (piezas; ReorderPoint de la sucursal) y ubicación
  // en almacén (lib/stock-item-settings.ts).
  lowStockAlert: number | null;
  storageLocation: string | null;
};

// Ubicación en almacén por variante (solo las que tienen una), para surtir
// pedidos. Solo pantallas internas: no va en la vista pública del pedido.
export async function getStorageLocationsByVariant(variantIds: string[]): Promise<Record<string, string>> {
  if (variantIds.length === 0) return {};
  const variants = await prisma.productVariant.findMany({
    where: { id: { in: [...new Set(variantIds)] }, stockItem: { storageLocation: { not: null } } },
    select: { id: true, stockItem: { select: { storageLocation: true } } },
  });
  return Object.fromEntries(variants.flatMap((v) => (v.stockItem?.storageLocation ? [[v.id, v.stockItem.storageLocation]] : [])));
}

// Foto del producto por variante (solo las que tienen una), para reconocer
// los artículos en Pedidos en línea y Apartados.
export async function getPhotosByVariant(variantIds: string[]): Promise<Record<string, string>> {
  if (variantIds.length === 0) return {};
  const variants = await prisma.productVariant.findMany({
    where: { id: { in: [...new Set(variantIds)] }, product: { imageUrl: { not: null } } },
    select: { id: true, product: { select: { imageUrl: true } } },
  });
  return Object.fromEntries(variants.flatMap((v) => (v.product.imageUrl ? [[v.id, v.product.imageUrl]] : [])));
}

export async function getVariantStockInfo(stockItemIds: string[]): Promise<Map<string, VariantStockInfo>> {
  const result = new Map<string, VariantStockInfo>();
  if (stockItemIds.length === 0) return result;
  const [stocks, batches, items, alerts] = await Promise.all([
    prisma.inventoryStock.findMany({
      where: { ingredientId: { in: stockItemIds }, stockLocationId: DEFAULT_STOCK_LOCATION_ID },
    }),
    prisma.ingredientBatch.findMany({
      where: { ingredientId: { in: stockItemIds }, stockLocationId: DEFAULT_STOCK_LOCATION_ID },
      orderBy: { receivedAt: "desc" },
    }),
    prisma.ingredient.findMany({ where: { id: { in: stockItemIds } }, select: { id: true, storageLocation: true } }),
    prisma.reorderPoint.findMany({
      where: { ingredientId: { in: stockItemIds }, stockLocationId: DEFAULT_STOCK_LOCATION_ID },
      select: { ingredientId: true, manualThreshold: true },
    }),
  ]);
  for (const id of stockItemIds) {
    const onHand = Math.max(0, stocks.find((s) => s.ingredientId === id)?.quantity.toNumber() ?? 0);
    let remaining = onHand;
    // Por caducidad y lote: el mismo día con dos lotes son dos renglones.
    const byLot = new Map<string, ExpiringLot>();
    for (const batch of batches.filter((b) => b.ingredientId === id)) {
      if (remaining <= 0) break;
      const take = Math.min(batch.quantity.toNumber(), remaining);
      remaining -= take;
      const date = batch.expirationDate ? batch.expirationDate.toISOString().slice(0, 10) : null;
      const lotNumber = batch.lotNumber ?? null;
      const key = `${date ?? ""}|${lotNumber ?? ""}`;
      const lot = byLot.get(key);
      if (lot) lot.quantity += take;
      else byLot.set(key, { date, quantity: take, lotNumber });
    }
    // Existencias sin entrada registrada (p. ej. ajuste manual o conteo).
    if (remaining > 0) {
      const lot = byLot.get("|");
      if (lot) lot.quantity += remaining;
      else byLot.set("|", { date: null, quantity: remaining, lotNumber: null });
    }
    const lots = [...byLot.values()].sort(
      (a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999") || (a.lotNumber ?? "").localeCompare(b.lotNumber ?? "")
    );
    const threshold = alerts.find((a) => a.ingredientId === id)?.manualThreshold;
    result.set(id, {
      onHand,
      lots,
      lowStockAlert: threshold == null ? null : threshold.toNumber(),
      storageLocation: items.find((i) => i.id === id)?.storageLocation ?? null,
    });
  }
  return result;
}

// Entrada de piezas a una variante de Pet Shop (entrada rápida en Productos o
// existencias iniciales al dar de alta el producto). Si el producto es
// comestible, la caducidad es obligatoria. Llamar con ensurePetStockItems ya
// aplicado en la misma transacción.
export async function addPetStockEntry(
  tx: Prisma.TransactionClient,
  input: {
    variantId: string;
    quantity: number;
    expirationDate?: string | null;
    lotNumber?: string | null;
    employeeId: string;
    note: string;
  }
) {
  if (!Number.isInteger(input.quantity) || input.quantity <= 0 || input.quantity > 100_000) {
    throw new Error("La cantidad debe ser un número entero de piezas mayor a cero.");
  }
  const expiration = input.expirationDate ? new Date(`${input.expirationDate}T12:00:00Z`) : null;
  if (expiration && Number.isNaN(expiration.getTime())) throw new Error("Fecha de caducidad inválida.");
  const variant = await tx.productVariant.findUniqueOrThrow({
    where: { id: input.variantId },
    include: { product: true },
  });
  if (!variant.stockItemId) {
    throw new Error("Esta variante no lleva inventario propio (solo los productos de reventa de Pet Shop).");
  }
  if (variant.product.tracksExpiration && !expiration) {
    throw new Error(`${variant.product.name} (${variant.name}) es comestible: captura la fecha de caducidad.`);
  }
  const quantity = new Prisma.Decimal(input.quantity);
  await tx.ingredientBatch.create({
    data: {
      ingredientId: variant.stockItemId,
      stockLocationId: DEFAULT_STOCK_LOCATION_ID,
      quantity,
      unit: "PIEZA",
      expirationDate: expiration,
      lotNumber: cleanLotNumber(input.lotNumber),
    },
  });
  await tx.inventoryStock.upsert({
    where: { ingredientId_stockLocationId: { ingredientId: variant.stockItemId, stockLocationId: DEFAULT_STOCK_LOCATION_ID } },
    update: { quantity: { increment: quantity } },
    create: { ingredientId: variant.stockItemId, stockLocationId: DEFAULT_STOCK_LOCATION_ID, quantity },
  });
  await tx.inventoryMovement.create({
    data: {
      type: "COMPRA",
      ingredientId: variant.stockItemId,
      stockLocationId: DEFAULT_STOCK_LOCATION_ID,
      quantity,
      unit: "PIEZA",
      branchId: DEFAULT_BRANCH_ID,
      employeeId: input.employeeId,
      notes: input.note,
    },
  });
}

// Nombre del proveedor cuando se captura un costo sin decir de quién es.
export const NO_SUPPLIER_NAME = "Sin proveedor";

export async function supplierByName(tx: Prisma.TransactionClient, name: string) {
  return (
    (await tx.supplier.findFirst({ where: { name: { equals: name, mode: "insensitive" }, isActive: true } })) ??
    (await tx.supplier.create({ data: { name } }))
  );
}

// Cambia el costo por pieza de un artículo ya creado (Productos → tabla de
// variantes): el del proveedor elegido o, si no tiene, uno "Sin proveedor".
// Devuelve el costo anterior.
export async function setStockItemCost(tx: Prisma.TransactionClient, ingredientId: string, cost: number): Promise<number | null> {
  const selected = await tx.ingredientSupplier.findFirst({ where: { ingredientId, isSelected: true } });
  const supplierId = selected?.supplierId ?? (await supplierByName(tx, NO_SUPPLIER_NAME)).id;
  const link = await tx.ingredientSupplier.upsert({
    where: { ingredientId_supplierId: { ingredientId, supplierId } },
    update: { cost, costUnit: "PIEZA", isSelected: true },
    create: { ingredientId, supplierId, cost, costUnit: "PIEZA", isSelected: true },
  });
  const previousCost = selected?.cost ?? null;
  await tx.ingredientCostHistory.create({
    data: { ingredientId, ingredientSupplierId: link.id, previousCost, newCost: cost, costUnit: "PIEZA", source: "Productos" },
  });
  return previousCost?.toNumber() ?? null;
}
