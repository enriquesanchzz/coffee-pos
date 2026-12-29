import "server-only";
import type { Prisma } from "@prisma/client";
import { normalizeBrand } from "./product-brand";

// La marca como ya está escrita en otro producto ("kong" → "KONG"), para que
// el filtro de la tienda no la muestre dos veces. El propio producto no
// cuenta: así se puede corregir cómo se escribe.
export async function canonicalBrand(
  db: Prisma.TransactionClient,
  raw: string | null | undefined,
  productId?: string
): Promise<string | null> {
  const brand = normalizeBrand(raw);
  if (!brand) return null;
  // Comparación literal: con mode "insensitive", % y _ serían comodines.
  const rows = await db.product.findMany({
    where: { brand: { not: null }, deletedAt: null, ...(productId ? { id: { not: productId } } : {}) },
    select: { brand: true },
    distinct: ["brand"],
  });
  return rows.find((r) => r.brand!.toLowerCase() === brand.toLowerCase())?.brand ?? brand;
}
