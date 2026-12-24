import "server-only";
import type { Prisma, PrismaClient } from "@prisma/client";

// Piezas de los kits (Product.isKit, lib/kits-shared.ts). Aparte de
// lib/kits.ts para que la tienda (lib/online-store.ts) y la caja las usen
// sin importarse en círculo.

type Db = Prisma.TransactionClient | PrismaClient;

export type KitPiece = { componentVariantId: string; stockItemId: string | null; quantity: number; label: string };

function label(productName: string, variantName: string) {
  const v = variantName.trim();
  return !v || /^[úu]nic[oa]$/i.test(v) ? productName : `${productName} · ${v}`;
}

// Piezas de cada kit entre las variantes dadas (las que no son kit no vienen).
export async function kitComponentsByVariant(db: Db, variantIds: string[]): Promise<Map<string, KitPiece[]>> {
  const result = new Map<string, KitPiece[]>();
  if (variantIds.length === 0) return result;
  const rows = await db.kitComponent.findMany({
    where: { kitVariantId: { in: variantIds } },
    select: {
      kitVariantId: true,
      quantity: true,
      component: { select: { id: true, name: true, stockItemId: true, product: { select: { name: true } } } },
    },
    orderBy: { id: "asc" },
  });
  for (const r of rows) {
    const list = result.get(r.kitVariantId) ?? [];
    list.push({
      componentVariantId: r.component.id,
      stockItemId: r.component.stockItemId,
      quantity: r.quantity,
      label: label(r.component.product.name, r.component.name),
    });
    result.set(r.kitVariantId, list);
  }
  return result;
}


// Kits que llevan alguna de estas piezas: { kitVariantId, componentVariantId, quantity }.
export async function kitsContaining(db: Db, componentVariantIds: string[]) {
  if (componentVariantIds.length === 0) return [];
  return db.kitComponent.findMany({
    where: { componentVariantId: { in: componentVariantIds } },
    select: { kitVariantId: true, componentVariantId: true, quantity: true },
  });
}
