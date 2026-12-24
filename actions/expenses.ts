"use server";

import { revalidatePath } from "next/cache";
import { BusinessUnit, ExpenseCategory, Prisma, type PaymentMethod } from "@prisma/client";
import { moveToTrash } from "@/lib/trash";
import { snapshotRow } from "@/lib/trash-shared";
import { safeAction } from "@/lib/safe-action";
import { recordAudit } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { assertSessionEmployee } from "@/lib/session";
import { requireAdminRole } from "@/lib/permissions";
import { zonedDateKey } from "@/lib/time";
import { diffFields } from "@/lib/audit-shared";
import {
  dateKeyToDb,
  dbDateToKey,
  isDateKey,
  MAX_EXPENSE,
  monthRange,
  parseMonthKey,
  sameDayInMonth,
  shiftMonth,
} from "@/lib/expense-shared";

// Gastos de operación (Compras → Gastos). Solo ADMINISTRADOR con sesión de
// Administración, como el resto de Compras.

const EXPENSE_METHODS: PaymentMethod[] = ["EFECTIVO", "TARJETA", "TRANSFERENCIA"];

export type ExpenseInput = {
  employeeId: string;
  date: string;
  category: ExpenseCategory;
  description: string;
  amount: number;
  paymentMethod: PaymentMethod;
  businessUnit: BusinessUnit | null;
  isFixed: boolean;
};

function validate(input: ExpenseInput) {
  if (!isDateKey(input.date)) throw new Error("Elige la fecha del gasto.");
  if (!Object.values(ExpenseCategory).includes(input.category)) throw new Error("Elige la categoría del gasto.");
  const description = typeof input.description === "string" ? input.description.trim() : "";
  if (!description) throw new Error("Describe el gasto (ej. renta de diciembre).");
  if (description.length > 200) throw new Error("La descripción puede tener hasta 200 caracteres.");
  if (typeof input.amount !== "number" || !Number.isFinite(input.amount) || input.amount <= 0) {
    throw new Error("El monto debe ser mayor a cero.");
  }
  if (input.amount > MAX_EXPENSE) throw new Error(`El monto no puede pasar de $${MAX_EXPENSE.toLocaleString("es-MX")}.`);
  if (!EXPENSE_METHODS.includes(input.paymentMethod)) throw new Error("Elige cómo se pagó.");
  if (input.businessUnit !== null && !Object.values(BusinessUnit).includes(input.businessUnit)) {
    throw new Error("Negocio inválido.");
  }
  return {
    date: dateKeyToDb(input.date),
    category: input.category,
    description,
    amount: new Prisma.Decimal(Math.round(input.amount * 100) / 100),
    paymentMethod: input.paymentMethod,
    businessUnit: input.businessUnit,
    isFixed: input.isFixed === true,
  };
}

function revalidate() {
  revalidatePath("/compras/gastos");
  revalidatePath("/reportes");
}

export const createExpense = safeAction(async function createExpense(input: ExpenseInput & { fromCashRegister?: boolean }) {
  await assertSessionEmployee(input.employeeId);
  await requireAdminRole(input.employeeId, DEFAULT_BRANCH_ID);
  const data = validate(input);

  await prisma.$transaction(async (tx) => {
    let cashMovementId: string | null = null;
    if (input.fromCashRegister) {
      // Sale de la caja del turno abierto: es un retiro de hoy, en efectivo.
      if (data.paymentMethod !== "EFECTIVO") throw new Error("Lo que sale de la caja se paga en efectivo.");
      if (dbDateToKey(data.date) !== zonedDateKey(new Date())) {
        throw new Error("Lo que sale de la caja es de hoy: cambia la fecha a hoy o desmarca “Sale de la caja”.");
      }
      const shift = await tx.shift.findFirst({ where: { branchId: DEFAULT_BRANCH_ID, status: "ABIERTO" } });
      if (!shift) throw new Error("No hay turno de caja abierto: desmarca “Sale de la caja”.");
      const movement = await tx.cashMovement.create({
        data: {
          shiftId: shift.id,
          type: "RETIRO",
          amount: data.amount,
          reason: `Gasto: ${data.description}`.slice(0, 200),
          employeeId: input.employeeId,
        },
      });
      cashMovementId = movement.id;
    }
    const expense = await tx.expense.create({
      data: { ...data, branchId: DEFAULT_BRANCH_ID, createdById: input.employeeId, cashMovementId },
    });
    await recordAudit(
      {
        action: "gastos.crear",
        actorId: input.employeeId,
        summary: `${data.description}: $${data.amount.toFixed(2)}${cashMovementId ? " (de la caja)" : ""}`,
        entityType: "Expense",
        entityId: expense.id,
        details: { categoria: data.category, monto: data.amount.toNumber(), fecha: dbDateToKey(data.date), metodo: data.paymentMethod },
      },
      tx
    );
  });
  if (input.fromCashRegister) revalidatePath("/caja");
  revalidate();
});

export const updateExpense = safeAction(async function updateExpense(input: ExpenseInput & { expenseId: string }) {
  await assertSessionEmployee(input.employeeId);
  await requireAdminRole(input.employeeId, DEFAULT_BRANCH_ID);
  const data = validate(input);
  const existing = await prisma.expense.findUnique({ where: { id: input.expenseId } });
  if (!existing || existing.branchId !== DEFAULT_BRANCH_ID) throw new Error("El gasto no existe.");
  // Ya salió de la caja: monto, forma de pago y día quedaron en el corte.
  if (
    existing.cashMovementId &&
    (!existing.amount.equals(data.amount) ||
      existing.paymentMethod !== data.paymentMethod ||
      existing.date.getTime() !== data.date.getTime())
  ) {
    throw new Error("Este gasto salió de la caja: su monto, fecha y forma de pago ya están en el corte y no se cambian.");
  }
  await prisma.expense.update({ where: { id: existing.id }, data });
  const cambios = diffFields(
    { descripcion: existing.description, categoria: existing.category, monto: existing.amount, fecha: dbDateToKey(existing.date), metodo: existing.paymentMethod, negocio: existing.businessUnit, fijo: existing.isFixed },
    { descripcion: data.description, categoria: data.category, monto: data.amount, fecha: dbDateToKey(data.date), metodo: data.paymentMethod, negocio: data.businessUnit, fijo: data.isFixed }
  );
  if (Object.keys(cambios).length > 0) {
    await recordAudit({
      action: "gastos.editar",
      actorId: input.employeeId,
      summary: `${data.description}: ${Object.keys(cambios).join(", ")}`,
      entityType: "Expense",
      entityId: existing.id,
      details: { cambios },
    });
  }
  revalidate();
});

// Quitar un gasto capturado por error. Si salió de la caja, el retiro se
// queda en el corte (el dinero sí salió); solo deja de contar como gasto.
export const removeExpense = safeAction(async function removeExpense(input: { employeeId: string; expenseId: string }) {
  await assertSessionEmployee(input.employeeId);
  await requireAdminRole(input.employeeId, DEFAULT_BRANCH_ID);
  const existing = await prisma.expense.findUnique({ where: { id: input.expenseId } });
  if (!existing || existing.branchId !== DEFAULT_BRANCH_ID) throw new Error("El gasto no existe.");
  // A la papelera (30 días para recuperarlo).
  await prisma.$transaction(async (tx) => {
    await tx.expense.delete({ where: { id: existing.id } });
    await moveToTrash(tx, {
      kind: "GASTO",
      entityId: existing.id,
      label: existing.description,
      detail: `$${existing.amount.toFixed(2)} · ${dbDateToKey(existing.date)}`,
      data: snapshotRow(existing),
      actorId: input.employeeId,
    });
  });
  await recordAudit({
    action: "gastos.quitar",
    actorId: input.employeeId,
    summary: `${existing.description}: $${existing.amount.toFixed(2)}`,
    entityType: "Expense",
    entityId: existing.id,
    details: { monto: existing.amount.toNumber(), fecha: dbDateToKey(existing.date), deLaCaja: existing.cashMovementId !== null },
  });
  revalidate();
});

// Repite en `month` los gastos fijos del mes anterior que no se hayan
// copiado ya. Regresa cuántos se agregaron y cuántos fijos tenía ese mes.
export const copyFixedExpenses = safeAction(async function copyFixedExpenses(input: { employeeId: string; month: string }) {
  await assertSessionEmployee(input.employeeId);
  await requireAdminRole(input.employeeId, DEFAULT_BRANCH_ID);
  if (!parseMonthKey(input.month)) throw new Error("Mes inválido.");
  const previous = monthRange(shiftMonth(input.month, -1));
  const target = monthRange(input.month);

  const result = await prisma.$transaction(async (tx) => {
    const sources = await tx.expense.findMany({
      where: {
        branchId: DEFAULT_BRANCH_ID,
        isFixed: true,
        date: { gte: dateKeyToDb(previous.from), lte: dateKeyToDb(previous.to) },
      },
    });
    const copies = await tx.expense.findMany({
      where: {
        branchId: DEFAULT_BRANCH_ID,
        copiedFromId: { in: sources.map((s) => s.id) },
        date: { gte: dateKeyToDb(target.from), lte: dateKeyToDb(target.to) },
      },
      select: { copiedFromId: true },
    });
    const already = new Set(copies.map((e) => e.copiedFromId));
    let created = 0;
    for (const source of sources) {
      if (already.has(source.id)) continue;
      await tx.expense.create({
        data: {
          branchId: DEFAULT_BRANCH_ID,
          date: dateKeyToDb(sameDayInMonth(dbDateToKey(source.date), input.month)),
          category: source.category,
          description: source.description,
          amount: source.amount,
          paymentMethod: source.paymentMethod,
          businessUnit: source.businessUnit,
          isFixed: true,
          copiedFromId: source.id,
          createdById: input.employeeId,
        },
      });
      created += 1;
    }
    return { created, found: sources.length };
  });
  revalidate();
  return result;
});
