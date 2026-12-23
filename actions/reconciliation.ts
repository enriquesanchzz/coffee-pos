"use server";

import { revalidatePath } from "next/cache";
import { safeAction } from "@/lib/safe-action";
import { recordAudit } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { assertSessionEmployee } from "@/lib/session";
import { requireAdminRole } from "@/lib/permissions";
import { zonedDateKey } from "@/lib/time";
import { dateKeyToDb, isDateKey } from "@/lib/expense-shared";
import { getExpectedForDay } from "@/lib/reconciliation";
import { saleFolio } from "@/lib/folio";
import { formatCurrency } from "@/lib/utils";
import {
  isReconciledMethod,
  reconciliationDifference,
  RECONCILED_METHOD_LABELS,
  type ReconciledMethod,
} from "@/lib/reconciliation-shared";

// Conciliación de pagos (Reportes → Conciliación). Solo ADMINISTRADOR.
async function requireActor(employeeId: string) {
  await assertSessionEmployee(employeeId);
  await requireAdminRole(employeeId, DEFAULT_BRANCH_ID);
}

function money(value: unknown, label: string) {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 10_000_000) throw new Error(`${label}: escribe una cantidad válida.`);
  return Math.round(n * 100) / 100;
}

function revalidate() {
  revalidatePath("/reportes/conciliacion");
}

export type SaveReconciliationInput = {
  employeeId: string;
  date: string;
  method: ReconciledMethod;
  received: number;
  fee: number;
  note?: string;
};

// Guarda (o corrige) lo que reportó la terminal o el banco ese día. Lo
// esperado se recalcula en el servidor y se guarda como foto: si después
// cambia (anulación, devolución), el día queda "Cambió, revisar".
export const saveReconciliation = safeAction(async function saveReconciliation(input: SaveReconciliationInput) {
  await requireActor(input.employeeId);
  if (!isDateKey(input.date)) throw new Error("Fecha inválida.");
  if (input.date > zonedDateKey(new Date())) throw new Error("No se puede conciliar un día que no ha pasado.");
  if (!isReconciledMethod(input.method)) throw new Error("Método de pago inválido.");
  const received = money(input.received, "Lo recibido");
  const fee = money(input.fee ?? 0, "La comisión");
  const note = (input.note ?? "").trim().slice(0, 500) || null;

  const expected = await getExpectedForDay(input.date, input.method);
  const difference = reconciliationDifference({ expected, received, fee });
  if (Math.abs(difference) >= 0.005 && !note) {
    throw new Error(`Hay una diferencia de ${formatCurrency(difference)}: escribe en la nota a qué se debe.`);
  }

  const date = dateKeyToDb(input.date);
  const where = { branchId_date_method: { branchId: DEFAULT_BRANCH_ID, date, method: input.method } };
  const before = await prisma.paymentReconciliation.findUnique({ where });
  await prisma.$transaction(async (tx) => {
    await tx.paymentReconciliation.upsert({
      where,
      create: { branchId: DEFAULT_BRANCH_ID, date, method: input.method, expected, received, fee, note, reconciledById: input.employeeId },
      update: { expected, received, fee, note, reconciledById: input.employeeId },
    });
    await recordAudit(
      {
        action: "pagos.conciliar",
        actorId: input.employeeId,
        entityType: "PaymentReconciliation",
        entityId: `${input.date}|${input.method}`,
        summary: `${RECONCILED_METHOD_LABELS[input.method]} del ${input.date}: esperado ${formatCurrency(expected)}, recibido ${formatCurrency(received)}${fee ? ` + comisión ${formatCurrency(fee)}` : ""}${Math.abs(difference) >= 0.005 ? ` (diferencia ${formatCurrency(difference)})` : ""}`,
        details: {
          ...(before
            ? { antes: { recibido: before.received.toNumber(), comision: before.fee.toNumber(), nota: before.note } }
            : {}),
          esperado: expected,
          recibido: received,
          comision: fee,
          diferencia: difference,
          ...(note ? { nota: note } : {}),
        },
      },
      tx
    );
  });
  revalidate();
  return { expected, difference };
});

export const removeReconciliation = safeAction(async function removeReconciliation(input: {
  employeeId: string;
  date: string;
  method: ReconciledMethod;
}) {
  await requireActor(input.employeeId);
  if (!isDateKey(input.date) || !isReconciledMethod(input.method)) throw new Error("Datos inválidos.");
  const where = { branchId_date_method: { branchId: DEFAULT_BRANCH_ID, date: dateKeyToDb(input.date), method: input.method } };
  const existing = await prisma.paymentReconciliation.findUnique({ where });
  if (!existing) return;
  await prisma.$transaction(async (tx) => {
    await tx.paymentReconciliation.delete({ where });
    await recordAudit(
      {
        action: "pagos.desconciliar",
        actorId: input.employeeId,
        entityType: "PaymentReconciliation",
        entityId: `${input.date}|${input.method}`,
        summary: `${RECONCILED_METHOD_LABELS[input.method]} del ${input.date} vuelve a pendiente`,
        details: { recibido: existing.received.toNumber(), comision: existing.fee.toNumber(), nota: existing.note },
      },
      tx
    );
  });
  revalidate();
});

// Transferencia vista en el banco (o se deshace).
export const setTransferVerified = safeAction(async function setTransferVerified(input: {
  employeeId: string;
  paymentId: string;
  verified: boolean;
}) {
  await requireActor(input.employeeId);
  const payment = await prisma.salePayment.findUnique({
    where: { id: input.paymentId },
    select: { id: true, method: true, amount: true, verifiedAt: true, sale: { select: { id: true, branchId: true } } },
  });
  if (!payment || payment.sale.branchId !== DEFAULT_BRANCH_ID || payment.method !== "TRANSFERENCIA") {
    throw new Error("La transferencia no existe.");
  }
  if (Boolean(payment.verifiedAt) === input.verified) return;
  await prisma.$transaction(async (tx) => {
    await tx.salePayment.update({
      where: { id: payment.id },
      data: input.verified ? { verifiedAt: new Date(), verifiedById: input.employeeId } : { verifiedAt: null, verifiedById: null },
    });
    await recordAudit(
      {
        action: input.verified ? "pagos.confirmar" : "pagos.desconfirmar",
        actorId: input.employeeId,
        entityType: "Sale",
        entityId: payment.sale.id,
        summary: `Transferencia de ${formatCurrency(payment.amount.toNumber())} (venta ${saleFolio(payment.sale.id)}) ${input.verified ? "confirmada en el banco" : "otra vez sin confirmar"}`,
      },
      tx
    );
  });
  revalidate();
});
