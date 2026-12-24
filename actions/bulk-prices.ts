"use server";

import { revalidatePath } from "next/cache";
import { safeAction } from "@/lib/safe-action";
import { prisma } from "@/lib/prisma";
import { recordAudit } from "@/lib/audit";
import { DEFAULT_BRANCH_ID, DELIVERY_PRODUCT_ID } from "@/lib/constants";
import { assertSessionEmployee } from "@/lib/session";
import { requireAdminRole, requirePermission } from "@/lib/permissions";
import {
  BULK_PRICES_HREF,
  MAX_BULK_VARIANTS,
  applyPriceRule,
  describePriceRule,
  parsePriceRule,
  type PriceRule,
} from "@/lib/bulk-prices-shared";

async function requirePriceEditor(employeeId: string) {
  await assertSessionEmployee(employeeId);
  await requirePermission(employeeId, DEFAULT_BRANCH_ID, "RECETA_MODIFICAR");
  await requireAdminRole(employeeId, DEFAULT_BRANCH_ID);
}

function refresh() {
  revalidatePath(BULK_PRICES_HREF);
  revalidatePath("/productos");
  revalidatePath("/pos");
  revalidatePath("/tienda", "layout");
}

const money = (n: number) => `$${Number.isInteger(n) ? n : n.toFixed(2)}`;

// Aplica la regla a las variantes elegidas. El servidor recalcula cada
// precio desde el que tiene hoy (no confía en la vista previa) y guarda el
// antes y el después para poder deshacer. Las que no cambian se omiten.
export const applyBulkPriceChange = safeAction(async function applyBulkPriceChange(input: {
  employeeId: string;
  variantIds: string[];
  rule: PriceRule;
}): Promise<{ batchId: string; changed: number }> {
  await requirePriceEditor(input.employeeId);
  const rule = parsePriceRule(input.rule ?? {});
  const ids = [...new Set(Array.isArray(input.variantIds) ? input.variantIds.filter((id) => typeof id === "string") : [])];
  if (ids.length === 0) throw new Error("Elige al menos un producto.");
  if (ids.length > MAX_BULK_VARIANTS) throw new Error(`Puedes cambiar hasta ${MAX_BULK_VARIANTS} precios a la vez.`);

  const description = describePriceRule(rule);
  const result = await prisma.$transaction(async (tx) => {
    const variants = await tx.productVariant.findMany({
      where: { id: { in: ids }, isActive: true, deliveryZone: null, productId: { not: DELIVERY_PRODUCT_ID }, product: { isActive: true } },
      select: { id: true, price: true, name: true, product: { select: { name: true } } },
    });
    const changes = variants
      .map((v) => ({ v, oldPrice: v.price.toNumber(), newPrice: applyPriceRule(v.price.toNumber(), rule) }))
      .filter((c) => c.newPrice !== c.oldPrice);
    if (changes.length === 0) throw new Error("Con esa regla ningún precio cambia.");
    const batch = await tx.priceChangeBatch.create({
      data: {
        description,
        createdById: input.employeeId,
        items: { create: changes.map((c) => ({ variantId: c.v.id, oldPrice: c.oldPrice, newPrice: c.newPrice })) },
      },
    });
    for (const c of changes) {
      await tx.productVariant.update({ where: { id: c.v.id }, data: { price: c.newPrice } });
    }
    const sample = changes
      .slice(0, 3)
      .map((c) => `${c.v.product.name} (${c.v.name}) ${money(c.oldPrice)} → ${money(c.newPrice)}`)
      .join("; ");
    await recordAudit(
      {
        action: "catalogo.precio",
        actorId: input.employeeId,
        entityType: "PriceChangeBatch",
        entityId: batch.id,
        summary: `Cambio en lote (${description}): ${changes.length} ${changes.length === 1 ? "precio" : "precios"}. ${sample}${
          changes.length > 3 ? "…" : ""
        }`,
        details: {
          regla: description,
          cambios: changes.map((c) => ({ producto: `${c.v.product.name} (${c.v.name})`, antes: c.oldPrice, despues: c.newPrice })),
        },
      },
      tx
    );
    return { batchId: batch.id, changed: changes.length };
  });
  refresh();
  return result;
});

// Deshacer un cambio en lote: cada variante vuelve a su precio anterior,
// salvo si su precio se cambió después (no se pisa ese cambio).
export const revertPriceBatch = safeAction(async function revertPriceBatch(input: {
  employeeId: string;
  batchId: string;
}): Promise<{ reverted: number; skipped: number }> {
  await requirePriceEditor(input.employeeId);
  const result = await prisma.$transaction(async (tx) => {
    const batch = await tx.priceChangeBatch.findUnique({
      where: { id: input.batchId },
      include: { items: { include: { variant: { select: { price: true, name: true, product: { select: { name: true } } } } } } },
    });
    if (!batch) throw new Error("Ese cambio ya no existe.");
    const { count } = await tx.priceChangeBatch.updateMany({
      where: { id: batch.id, revertedAt: null },
      data: { revertedAt: new Date(), revertedById: input.employeeId },
    });
    if (count === 0) throw new Error("Ese cambio ya se deshizo.");
    let reverted = 0;
    const skipped: string[] = [];
    for (const item of batch.items) {
      if (!item.variant.price.equals(item.newPrice)) {
        skipped.push(`${item.variant.product.name} (${item.variant.name})`);
        continue;
      }
      await tx.productVariant.update({ where: { id: item.variantId }, data: { price: item.oldPrice } });
      reverted++;
    }
    await recordAudit(
      {
        action: "catalogo.precio",
        actorId: input.employeeId,
        entityType: "PriceChangeBatch",
        entityId: batch.id,
        summary: `Deshizo el cambio en lote (${batch.description}): ${reverted} ${
          reverted === 1 ? "precio volvió" : "precios volvieron"
        } a su valor anterior${skipped.length
            ? `; ${skipped.length} ${skipped.length === 1 ? "se dejó porque se cambió" : "se dejaron porque se cambiaron"} después`
            : ""}.`,
        details: { regla: batch.description, revertidos: reverted, omitidos: skipped },
      },
      tx
    );
    return { reverted, skipped: skipped.length };
  });
  refresh();
  return result;
});
