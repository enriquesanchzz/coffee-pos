"use server";

import { safeAction } from "@/lib/safe-action";
import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { DEFAULT_BRANCH_ID, DEFAULT_STOCK_LOCATION_ID } from "@/lib/constants";
import { assertSessionEmployee } from "@/lib/session";
import { requireAdminRole, requirePermission } from "@/lib/permissions";
import { generateInternalEan13, normalizeBarcode } from "@/lib/barcode";
import { ensurePetStockItems } from "@/lib/pet-stock";

// Pet Shop: código de barras por variante, entradas de mercancía y
// "comestible" (caducidad). Ver lib/pet-stock.ts.

async function requireProductAdmin(employeeId: string) {
  await assertSessionEmployee(employeeId);
  await requirePermission(employeeId, DEFAULT_BRANCH_ID, "PRODUCTO_CREAR");
  await requireAdminRole(employeeId, DEFAULT_BRANCH_ID);
}

function refresh() {
  revalidatePath("/productos");
  revalidatePath("/inventario");
  revalidatePath("/pos");
}

// Captura (escrito o escaneado) el código del fabricante; vacío lo quita.
export const setVariantBarcode = safeAction(async function setVariantBarcode(input: {
  employeeId: string;
  variantId: string;
  barcode: string;
}) {
  await requireProductAdmin(input.employeeId);
  const { code, error } = normalizeBarcode(input.barcode);
  if (error) throw new Error(error);
  await prisma.productVariant.update({ where: { id: input.variantId }, data: { barcode: code } });
  refresh();
  return { barcode: code };
});

// Genera un código interno (EAN-13 de uso en tienda) para productos sin
// código de fabricante.
export const generateVariantBarcode = safeAction(async function generateVariantBarcode(input: {
  employeeId: string;
  variantId: string;
}) {
  await requireProductAdmin(input.employeeId);
  for (let attempt = 0; attempt < 10; attempt++) {
    const code = generateInternalEan13();
    try {
      await prisma.productVariant.update({ where: { id: input.variantId }, data: { barcode: code } });
      refresh();
      return { barcode: code };
    } catch (err) {
      if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002")) throw err;
    }
  }
  throw new Error("No se pudo generar un código único. Intenta de nuevo.");
});

// Comestible (snacks, premios): pide caducidad en cada entrada.
export const setProductTracksExpiration = safeAction(async function setProductTracksExpiration(input: {
  employeeId: string;
  productId: string;
  tracksExpiration: boolean;
}) {
  await requireProductAdmin(input.employeeId);
  await prisma.$transaction(async (tx) => {
    await tx.product.update({ where: { id: input.productId }, data: { tracksExpiration: input.tracksExpiration } });
    await ensurePetStockItems(tx);
  });
  refresh();
});

// Tienda en línea: si el producto se muestra y su descripción.
export const setProductOnlineInfo = safeAction(async function setProductOnlineInfo(input: {
  employeeId: string;
  productId: string;
  showOnline: boolean;
  onlineDescription: string;
}) {
  await requireProductAdmin(input.employeeId);
  const description = input.onlineDescription.trim();
  if (description.length > 1000) throw new Error("La descripción puede tener hasta 1000 caracteres.");
  await prisma.product.update({
    where: { id: input.productId },
    data: { showOnline: input.showOnline, onlineDescription: description || null },
  });
  refresh();
  revalidatePath("/tienda");
});

// Entrada rápida de mercancía sin orden de compra (las órdenes siguen en
// Compras): suma piezas al inventario de la variante y, si es comestible,
// registra su caducidad.
export const addVariantStock = safeAction(async function addVariantStock(input: {
  employeeId: string;
  variantId: string;
  quantity: number;
  expirationDate?: string; // AAAA-MM-DD
  note?: string;
}) {
  await assertSessionEmployee(input.employeeId);
  await requirePermission(input.employeeId, DEFAULT_BRANCH_ID, "INVENTARIO_AJUSTAR");
  await requireAdminRole(input.employeeId, DEFAULT_BRANCH_ID);
  if (!Number.isInteger(input.quantity) || input.quantity <= 0 || input.quantity > 100_000) {
    throw new Error("La cantidad debe ser un número entero de piezas mayor a cero.");
  }
  const expiration = input.expirationDate ? new Date(`${input.expirationDate}T12:00:00Z`) : null;
  if (expiration && Number.isNaN(expiration.getTime())) throw new Error("Fecha de caducidad inválida.");

  await prisma.$transaction(async (tx) => {
    await ensurePetStockItems(tx);
    const variant = await tx.productVariant.findUniqueOrThrow({
      where: { id: input.variantId },
      include: { product: true },
    });
    if (!variant.stockItemId) {
      throw new Error("Esta variante no lleva inventario propio (solo los productos de reventa de Pet Shop).");
    }
    if (variant.product.tracksExpiration && !expiration) {
      throw new Error("Este producto es comestible: captura la fecha de caducidad.");
    }
    const quantity = new Prisma.Decimal(input.quantity);
    await tx.ingredientBatch.create({
      data: {
        ingredientId: variant.stockItemId,
        stockLocationId: DEFAULT_STOCK_LOCATION_ID,
        quantity,
        unit: "PIEZA",
        expirationDate: expiration,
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
        notes: `Entrada rápida (Productos)${input.note?.trim() ? `: ${input.note.trim()}` : ""}`,
      },
    });
  });
  refresh();
});
