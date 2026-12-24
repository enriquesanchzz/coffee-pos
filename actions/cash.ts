"use server";

import { openCashDrawerAfterCash } from "@/lib/cash-drawer";
import { safeAction } from "@/lib/safe-action";
import { recordAudit } from "@/lib/audit";
import { revalidatePath } from "next/cache";
import { CashMovementType, ExpenseCategory } from "@prisma/client";
import { zonedDateKey } from "@/lib/time";
import { dateKeyToDb } from "@/lib/expense-shared";
import { prisma } from "@/lib/prisma";
import { assertSessionEmployee } from "@/lib/session";
import { requirePermission } from "@/lib/permissions";

// Tope de un retiro/ingreso: la columna es Decimal(10, 2) y un monto
// enorme por un dedo de más descuadra el corte.
const MAX_CASH_MOVEMENT = 1_000_000;

export type CreateCashMovementInput = {
  shiftId: string;
  employeeId: string;
  type: CashMovementType;
  amount: number;
  reason: string;
  // Retiro que es un gasto del negocio (compra de hielo, garrafón…): se
  // registra también en Compras → Gastos con esta categoría.
  expenseCategory?: ExpenseCategory;
};

export const createCashMovement = safeAction(async function createCashMovement(input: CreateCashMovementInput) {
  await assertSessionEmployee(input.employeeId);
  if (typeof input.amount !== "number" || !Number.isFinite(input.amount) || input.amount <= 0) {
    throw new Error("El monto debe ser mayor a cero.");
  }
  if (input.amount > MAX_CASH_MOVEMENT) {
    throw new Error(`El monto no puede pasar de $${MAX_CASH_MOVEMENT.toLocaleString("es-MX")}.`);
  }
  if (input.type !== "RETIRO" && input.type !== "INGRESO") {
    throw new Error("Tipo de movimiento inválido.");
  }
  const reason = typeof input.reason === "string" ? input.reason.trim() : "";
  if (!reason) {
    throw new Error("Captura el motivo del movimiento.");
  }
  if (reason.length > 200) {
    throw new Error("El motivo puede tener hasta 200 caracteres.");
  }

  const shift = await prisma.shift.findUnique({ where: { id: input.shiftId } });
  if (!shift || shift.status !== "ABIERTO") {
    throw new Error("No hay un turno abierto válido para este movimiento.");
  }

  await requirePermission(input.employeeId, shift.branchId, "CAJA_CHICA_MODIFICAR");

  if (input.expenseCategory !== undefined) {
    if (input.type !== "RETIRO") throw new Error("Solo un retiro puede ser un gasto.");
    if (!Object.values(ExpenseCategory).includes(input.expenseCategory)) throw new Error("Categoría de gasto inválida.");
  }
  const amount = Math.round(input.amount * 100) / 100;

  await prisma.$transaction(async (tx) => {
    const movement = await tx.cashMovement.create({
      data: {
        shiftId: input.shiftId,
        employeeId: input.employeeId,
        type: input.type,
        amount,
        reason,
      },
    });
    await recordAudit(
      {
        action: "caja.movimiento",
        actorId: input.employeeId,
        summary: `${input.type === "RETIRO" ? "Retiro" : "Ingreso"} de $${amount.toFixed(2)}: ${reason}${input.expenseCategory ? " (gasto)" : ""}`,
        entityType: "Shift",
        entityId: shift.id,
        branchId: shift.branchId,
        details: { tipo: input.type, monto: amount, movimiento: movement.id },
      },
      tx
    );
    if (input.expenseCategory) {
      await tx.expense.create({
        data: {
          branchId: shift.branchId,
          date: dateKeyToDb(zonedDateKey(new Date())),
          category: input.expenseCategory,
          description: reason,
          amount,
          paymentMethod: "EFECTIVO",
          createdById: input.employeeId,
          cashMovementId: movement.id,
        },
      });
    }
  });

  openCashDrawerAfterCash();
  revalidatePath("/pos");
  revalidatePath("/caja");
});
