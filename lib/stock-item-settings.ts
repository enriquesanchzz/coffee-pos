import "server-only";
import type { Prisma } from "@prisma/client";
import { DEFAULT_STOCK_LOCATION_ID } from "@/lib/constants";
import { STORAGE_LOCATION_MAX } from "@/lib/stock-item-settings-shared";

// Alerta de stock bajo y ubicación en almacén de un artículo de inventario
// (Pet Shop: uno por variante, lib/pet-stock.ts). La alerta es el mismo
// mínimo de Configuración → Inventario (ReorderPoint de la sucursal): por
// debajo, el artículo sale como "stock bajo" en Inventario y en el resumen
// de Administración.
export async function saveStockItemSettings(
  tx: Prisma.TransactionClient,
  ingredientId: string,
  input: { lowStockAlert?: number | null; storageLocation?: string | null }
) {
  if (input.storageLocation !== undefined) {
    const location = input.storageLocation?.replace(/\s+/g, " ").trim() ?? "";
    if (location.length > STORAGE_LOCATION_MAX) {
      throw new Error(`La ubicación puede tener hasta ${STORAGE_LOCATION_MAX} caracteres.`);
    }
    await tx.ingredient.update({ where: { id: ingredientId }, data: { storageLocation: location || null } });
  }
  if (input.lowStockAlert !== undefined) {
    const where = { ingredientId, stockLocationId: DEFAULT_STOCK_LOCATION_ID };
    if (input.lowStockAlert === null) {
      await tx.reorderPoint.deleteMany({ where });
      return;
    }
    if (!Number.isInteger(input.lowStockAlert) || input.lowStockAlert < 0 || input.lowStockAlert > 100_000) {
      throw new Error("La alerta de stock bajo debe ser un número entero de piezas (0 a 100,000).");
    }
    const { baseUnit } = await tx.ingredient.findUniqueOrThrow({ where: { id: ingredientId }, select: { baseUnit: true } });
    await tx.reorderPoint.upsert({
      where: { ingredientId_stockLocationId: where },
      update: { manualThreshold: input.lowStockAlert, unit: baseUnit },
      create: { ...where, manualThreshold: input.lowStockAlert, unit: baseUnit },
    });
  }
}
