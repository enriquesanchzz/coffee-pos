"use server";

import { safeAction } from "@/lib/safe-action";
import { recordAudit } from "@/lib/audit";
import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { DEFAULT_BRANCH_ID, DEFAULT_STOCK_LOCATION_ID } from "@/lib/constants";
import { findEmployeeByPin, getSessionEmployeeId, assertSessionEmployee, SessionExpiredError } from "@/lib/session";
import { requirePermission, requireAdminRole } from "@/lib/permissions";

// No existe un permiso específico de "conteos" en el catálogo — se usa
// INVENTARIO_AJUSTAR, igual que Transferencias (nivel GERENTE en la matriz).

export type CreatePhysicalCountLineInput = {
  ingredientId: string;
  physicalQty: number;
};

export type CreatePhysicalCountInput = {
  employeeId: string;
  lines: CreatePhysicalCountLineInput[];
};

// Una sola sesión de captura — no hay estado ABIERTO resumible en este
// pase (mismo criterio que la recepción de órdenes de compra). theoreticalQty
// se congela del InventoryStock actual en el momento del submit. No toca
// inventario todavía: eso pasa solo si se aprueba (approvePhysicalCount).
export const createPhysicalCount = safeAction(async function createPhysicalCount(input: CreatePhysicalCountInput) {
  await assertSessionEmployee(input.employeeId);
  if (input.lines.length === 0) {
    throw new Error("Captura al menos un ingrediente.");
  }
  for (const line of input.lines) {
    if (line.physicalQty < 0) {
      throw new Error("La cantidad física no puede ser negativa.");
    }
  }

  await requirePermission(input.employeeId, DEFAULT_BRANCH_ID, "INVENTARIO_AJUSTAR");
  await requireAdminRole(input.employeeId, DEFAULT_BRANCH_ID);

  const count = await prisma.$transaction(async (tx) => {
    const stocks = await tx.inventoryStock.findMany({
      where: {
        stockLocationId: DEFAULT_STOCK_LOCATION_ID,
        ingredientId: { in: input.lines.map((line) => line.ingredientId) },
      },
    });
    const stockByIngredient = new Map(stocks.map((stock) => [stock.ingredientId, stock.quantity]));

    const ingredients = await tx.ingredient.findMany({
      where: { id: { in: input.lines.map((line) => line.ingredientId) } },
    });
    const ingredientById = new Map(ingredients.map((ingredient) => [ingredient.id, ingredient]));

    return tx.physicalCount.create({
      data: {
        branchId: DEFAULT_BRANCH_ID,
        performedById: input.employeeId,
        status: "PENDIENTE_APROBACION",
        lines: {
          create: input.lines.map((line) => ({
            ingredientId: line.ingredientId,
            theoreticalQty: stockByIngredient.get(line.ingredientId) ?? new Prisma.Decimal(0),
            physicalQty: line.physicalQty,
            unit: ingredientById.get(line.ingredientId)!.baseUnit,
          })),
        },
      },
    });
  });

  revalidatePath("/compras/conteos");

  return { id: count.id };
});

export type ApprovePhysicalCountInput = {
  physicalCountId: string;
  confirmingPin: string;
  decision: "APROBADO" | "RECHAZADO";
};

// Requiere el PIN de un empleado distinto de quien hizo el conteo, con
// permiso para ajustar inventario — mismo patrón que la doble confirmación
// de Caja (verifyConfirmingEmployee en actions/shift.ts). Si se aprueba,
// ajusta InventoryStock al valor físico donde hubo diferencia y registra
// InventoryMovement tipo CONTEO_FISICO_AJUSTE. Si se rechaza, no toca
// inventario — el conteo se descarta.
export const approvePhysicalCount = safeAction(async function approvePhysicalCount(input: ApprovePhysicalCountInput) {
  // Además del PIN del aprobador, exige una sesión de ADMINISTRADOR activa
  // (como la página /compras/conteos/[id] desde la que se llama) — antes
  // bastaba con conocer un PIN para aprobar desde fuera de la app.
  const sessionEmployeeId = await getSessionEmployeeId();
  if (!sessionEmployeeId) {
    throw new SessionExpiredError("Necesitas iniciar sesión para aprobar un conteo.");
  }
  await requireAdminRole(sessionEmployeeId, DEFAULT_BRANCH_ID);

  await prisma.$transaction(async (tx) => {
    const count = await tx.physicalCount.findUnique({
      where: { id: input.physicalCountId },
      include: { lines: true },
    });
    if (!count) {
      throw new Error("El conteo no existe.");
    }
    if (count.status !== "PENDIENTE_APROBACION") {
      throw new Error("Este conteo ya fue resuelto.");
    }

    const approver = await findEmployeeByPin(input.confirmingPin);
    if (!approver) {
      throw new Error("PIN de aprobación incorrecto.");
    }
    if (approver.id === count.performedById) {
      throw new Error("La aprobación debe ser de un empleado distinto de quien hizo el conteo.");
    }
    await requirePermission(approver.id, DEFAULT_BRANCH_ID, "INVENTARIO_AJUSTAR");
    await requireAdminRole(approver.id, DEFAULT_BRANCH_ID);

    if (input.decision === "APROBADO") {
      for (const line of count.lines) {
        const diff = line.physicalQty.sub(line.theoreticalQty);
        if (diff.isZero()) continue;

        await tx.inventoryStock.upsert({
          where: {
            ingredientId_stockLocationId: {
              ingredientId: line.ingredientId,
              stockLocationId: DEFAULT_STOCK_LOCATION_ID,
            },
          },
          // Se aplica la diferencia contada, no el valor físico tal cual:
          // las ventas entre el conteo y la aprobación ya descontaron
          // stock, y fijarlo en physicalQty las "regresaba" al inventario.
          // Sin fila de stock (create) no hubo movimientos desde entonces,
          // así que el físico es el valor correcto.
          update: { quantity: { increment: diff } },
          create: {
            ingredientId: line.ingredientId,
            stockLocationId: DEFAULT_STOCK_LOCATION_ID,
            quantity: line.physicalQty,
          },
        });

        await tx.inventoryMovement.create({
          data: {
            type: "CONTEO_FISICO_AJUSTE",
            ingredientId: line.ingredientId,
            stockLocationId: DEFAULT_STOCK_LOCATION_ID,
            quantity: diff,
            unit: line.unit,
            branchId: DEFAULT_BRANCH_ID,
            employeeId: approver.id,
            notes: `Conteo físico ${count.id}`,
          },
        });
      }
    }

    await tx.physicalCount.update({
      where: { id: count.id },
      data: { status: input.decision, closedAt: new Date(), approvedById: approver.id },
    });
    await recordAudit(
      {
        action: "inventario.conteo",
        actorId: approver.id,
        summary: `${input.decision === "APROBADO" ? "Aprobó" : "Rechazó"} el conteo físico ${count.id.slice(-8).toUpperCase()}`,
        entityType: "PhysicalCount",
        entityId: count.id,
        details: { decision: input.decision },
      },
      tx
    );
  });

  revalidatePath("/compras/conteos");
  revalidatePath(`/compras/conteos/${input.physicalCountId}`);
  revalidatePath("/inventario");
});
