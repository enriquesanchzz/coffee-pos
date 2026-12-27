import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";

type Tx = Prisma.TransactionClient;

// Borra de verdad un producto que nunca se vendió ni se usó en otro lado
// (pedidos, combos, promociones, recompensas, cupones, compras, conteos),
// junto con sus variantes, recetas y — en Pet Shop — su artículo de
// inventario con las existencias iniciales. Si algo lo usa, la llave
// foránea de Postgres lo impide (P2003).
export async function hardDeleteProduct(tx: Tx, productId: string) {
  const product = await tx.product.findUniqueOrThrow({
    where: { id: productId },
    include: { variants: { select: { id: true, stockItemId: true } } },
  });
  const variantIds = product.variants.map((v) => v.id);
  const stockItemIds = product.variants.map((v) => v.stockItemId).filter((id): id is string => !!id);
  const versions = await tx.recipeVersion.findMany({
    where: { recipe: { productVariantId: { in: variantIds } } },
    select: { id: true },
  });
  const versionIds = versions.map((v) => v.id);
  await tx.recipeCostHistory.deleteMany({ where: { recipeVersionId: { in: versionIds } } });
  await tx.recipeIngredient.deleteMany({ where: { recipeVersionId: { in: versionIds } } });
  await tx.recipeVersion.deleteMany({ where: { id: { in: versionIds } } });
  await tx.recipe.deleteMany({ where: { productVariantId: { in: variantIds } } });
  await tx.modifierOption.deleteMany({ where: { group: { productVariantId: { in: variantIds } } } });
  await tx.variantModifierGroup.deleteMany({ where: { productVariantId: { in: variantIds } } });
  await tx.branchProduct.deleteMany({ where: { productId: product.id } });
  // Pet Shop: su artículo de inventario propio (entradas, lotes, mínimos).
  if (stockItemIds.length > 0) {
    await tx.inventoryMovement.deleteMany({ where: { ingredientId: { in: stockItemIds }, relatedSaleItemId: null } });
    await tx.ingredientBatch.deleteMany({ where: { ingredientId: { in: stockItemIds } } });
    await tx.inventoryStock.deleteMany({ where: { ingredientId: { in: stockItemIds } } });
    await tx.reorderPoint.deleteMany({ where: { ingredientId: { in: stockItemIds } } });
    // El historial apunta al costo por proveedor: va primero.
    await tx.ingredientCostHistory.deleteMany({ where: { ingredientId: { in: stockItemIds } } });
    await tx.ingredientSupplier.deleteMany({ where: { ingredientId: { in: stockItemIds } } });
  }
  await tx.productVariant.deleteMany({ where: { productId: product.id } });
  await tx.product.delete({ where: { id: product.id } });
  if (stockItemIds.length > 0) {
    await tx.ingredient.deleteMany({ where: { id: { in: stockItemIds } } });
  }
}

export function isForeignKeyError(err: unknown) {
  return (
    (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2003") ||
    (err instanceof Error && /foreign key|23503/i.test(err.message))
  );
}

class DryRun extends Error {}

// ¿Se podría borrar de verdad? Se intenta dentro de una transacción que
// siempre se deshace: así la regla es exactamente la del borrado real.
export async function canHardDeleteProduct(productId: string) {
  try {
    await prisma.$transaction(async (tx) => {
      await hardDeleteProduct(tx, productId);
      throw new DryRun();
    });
  } catch (err) {
    if (err instanceof DryRun) return true;
    if (isForeignKeyError(err)) return false;
    throw err;
  }
  return true;
}
