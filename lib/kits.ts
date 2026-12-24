import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { DEFAULT_STOCK_LOCATION_ID } from "./constants";
import { kitSavings } from "./kits-shared";
import { availableByVariant, variantLabel } from "./online-store";
export { kitComponentsByVariant, type KitPiece } from "./kit-pieces";

type Db = Prisma.TransactionClient | typeof prisma;

// Productos que pueden ser pieza de un kit: Pet Shop de reventa, activos,
// con inventario propio y que no son kit.
const COMPONENT_WHERE = {
  isActive: true,
  stockItemId: { not: null },
  product: { isActive: true, isKit: false, type: "REVENTA_DIRECTA", category: { businessUnit: "PET_SHOP" } },
} satisfies Prisma.ProductVariantWhereInput;

export async function listKitComponentOptions() {
  const variants = await prisma.productVariant.findMany({
    where: COMPONENT_WHERE,
    select: { id: true, name: true, price: true, product: { select: { name: true } } },
    orderBy: [{ product: { name: "asc" } }, { name: "asc" }],
  });
  return variants.map((v) => ({ id: v.id, label: variantLabel(v.product.name, v.name), price: v.price.toNumber() }));
}

export async function assertKitComponents(db: Db, variantIds: string[]) {
  const ok = await db.productVariant.count({ where: { id: { in: variantIds }, ...COMPONENT_WHERE } });
  if (ok !== variantIds.length) {
    throw new Error("Las piezas de un kit son productos de Pet Shop activos, con inventario y que no son kit.");
  }
}

// Costo de una pieza: el del proveedor elegido de su artículo de inventario.
async function pieceCosts(db: Db, stockItemIds: string[]) {
  const rows = await db.ingredientSupplier.findMany({
    where: { ingredientId: { in: stockItemIds }, isSelected: true },
    select: { ingredientId: true, cost: true },
  });
  return new Map(rows.map((r) => [r.ingredientId, r.cost.toNumber()]));
}

export type KitRow = {
  productId: string;
  variantId: string;
  name: string;
  categoryId: string;
  price: number;
  isActive: boolean;
  showOnline: boolean;
  components: { variantId: string; label: string; quantity: number; price: number; onHand: number }[];
  separate: number;
  savings: number;
  savingsPercent: number;
  cost: number | null;
  available: number;
};

export async function listKits(): Promise<KitRow[]> {
  const products = await prisma.product.findMany({
    where: { isKit: true, deletedAt: null },
    orderBy: [{ isActive: "desc" }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      categoryId: true,
      isActive: true,
      showOnline: true,
      variants: {
        orderBy: { id: "asc" },
        take: 1,
        select: {
          id: true,
          price: true,
          isActive: true,
          stockItemId: true,
          kitComponents: {
            orderBy: { id: "asc" },
            select: {
              quantity: true,
              component: { select: { id: true, name: true, price: true, stockItemId: true, product: { select: { name: true } } } },
            },
          },
        },
      },
    },
  });
  const variants = products.flatMap((p) => p.variants);
  const stockIds = variants.flatMap((v) => v.kitComponents.map((c) => c.component.stockItemId).filter((id): id is string => !!id));
  const [available, costs, stocks] = await Promise.all([
    availableByVariant(prisma, variants.map((v) => ({ id: v.id, stockItemId: null }))),
    pieceCosts(prisma, stockIds),
    prisma.inventoryStock.findMany({
      where: { ingredientId: { in: stockIds }, stockLocationId: DEFAULT_STOCK_LOCATION_ID },
      select: { ingredientId: true, quantity: true },
    }),
  ]);
  const onHand = new Map(stocks.map((s) => [s.ingredientId, Math.floor(s.quantity.toNumber())]));
  return products.flatMap((p) => {
    const v = p.variants[0];
    if (!v) return [];
    const components = v.kitComponents.map((c) => ({
      variantId: c.component.id,
      label: variantLabel(c.component.product.name, c.component.name),
      quantity: c.quantity,
      price: c.component.price.toNumber(),
      onHand: onHand.get(c.component.stockItemId ?? "") ?? 0,
    }));
    const price = v.price.toNumber();
    const { separate, savings, percent } = kitSavings(price, components);
    const pieceCost = v.kitComponents.map((c) => costs.get(c.component.stockItemId ?? ""));
    const cost = pieceCost.every((c) => c !== undefined)
      ? Math.round(v.kitComponents.reduce((sum, c, i) => sum + c.quantity * (pieceCost[i] ?? 0), 0) * 100) / 100
      : null;
    return [
      {
        productId: p.id,
        variantId: v.id,
        name: p.name,
        categoryId: p.categoryId,
        price,
        isActive: p.isActive && v.isActive,
        showOnline: p.showOnline,
        components,
        separate,
        savings,
        savingsPercent: percent,
        cost,
        available: available.get(v.id) ?? 0,
      },
    ];
  });
}

export async function listKitCategories() {
  return prisma.productCategory.findMany({
    where: { businessUnit: "PET_SHOP" },
    select: { id: true, name: true, parent: { select: { name: true } } },
    orderBy: { name: "asc" },
  });
}
