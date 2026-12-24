import "server-only";
import type { BusinessUnit } from "@prisma/client";
import { prisma } from "./prisma";
import { DELIVERY_PRODUCT_ID } from "./constants";
import { calculateRecipeVersionCost } from "./recipe-cost";

// Cambio de precios en lote (lib/bulk-prices-shared.ts): las variantes que
// se pueden cambiar, con su costo para avisar del margen, y el historial
// de cambios para deshacerlos.

export type BulkPriceRow = {
  variantId: string;
  productId: string;
  productName: string;
  variantName: string;
  categoryId: string;
  categoryName: string;
  businessUnit: BusinessUnit;
  price: number;
  // Costo por pieza: receta (insumos cotizados) o proveedor elegido; null si no se conoce.
  cost: number | null;
};

export async function getBulkPriceRows(): Promise<BulkPriceRow[]> {
  const products = await prisma.product.findMany({
    where: { isActive: true, id: { not: DELIVERY_PRODUCT_ID } },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      type: true,
      category: { select: { id: true, name: true, businessUnit: true } },
      variants: {
        where: { isActive: true, deliveryZone: null },
        orderBy: { price: "asc" },
        select: {
          id: true,
          name: true,
          price: true,
          stockItem: { select: { suppliers: { where: { isSelected: true }, take: 1, select: { cost: true } } } },
          recipes: {
            where: { kind: "PRODUCTO_VENDIBLE" },
            take: 1,
            select: { versions: { where: { isActive: true }, take: 1, select: { id: true, _count: { select: { ingredients: true } } } } },
          },
        },
      },
    },
  });
  const rows: BulkPriceRow[] = [];
  for (const p of products) {
    for (const v of p.variants) {
      let cost: number | null = null;
      if (p.type === "RECETA") {
        const version = v.recipes[0]?.versions[0];
        if (version && version._count.ingredients > 0) cost = (await calculateRecipeVersionCost(prisma, version.id)).toNumber();
      } else {
        cost = v.stockItem?.suppliers[0]?.cost.toNumber() ?? null;
      }
      rows.push({
        variantId: v.id,
        productId: p.id,
        productName: p.name,
        variantName: v.name,
        categoryId: p.category.id,
        categoryName: p.category.name,
        businessUnit: p.category.businessUnit,
        price: v.price.toNumber(),
        cost: cost !== null && cost > 0 ? cost : null,
      });
    }
  }
  return rows;
}

export type PriceBatchView = {
  id: string;
  description: string;
  createdAt: string;
  createdBy: string | null;
  revertedAt: string | null;
  revertedBy: string | null;
  count: number;
  // Primeros productos, para reconocer el cambio.
  sample: { productName: string; variantName: string; oldPrice: number; newPrice: number }[];
};

export async function listPriceBatches(limit = 15): Promise<PriceBatchView[]> {
  const batches = await prisma.priceChangeBatch.findMany({
    orderBy: { createdAt: "desc" },
    take: limit,
    include: {
      createdBy: { select: { name: true } },
      revertedBy: { select: { name: true } },
      _count: { select: { items: true } },
      items: {
        take: 3,
        orderBy: { id: "asc" },
        select: { oldPrice: true, newPrice: true, variant: { select: { name: true, product: { select: { name: true } } } } },
      },
    },
  });
  return batches.map((b) => ({
    id: b.id,
    description: b.description,
    createdAt: b.createdAt.toISOString(),
    createdBy: b.createdBy?.name ?? null,
    revertedAt: b.revertedAt?.toISOString() ?? null,
    revertedBy: b.revertedBy?.name ?? null,
    count: b._count.items,
    sample: b.items.map((i) => ({
      productName: i.variant.product.name,
      variantName: i.variant.name,
      oldPrice: i.oldPrice.toNumber(),
      newPrice: i.newPrice.toNumber(),
    })),
  }));
}
