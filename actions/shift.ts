"use server";

import { safeAction } from "@/lib/safe-action";
import { recordAudit } from "@/lib/audit";
import { assertMoney } from "@/lib/validation";
import { revalidatePath } from "next/cache";
import { Permission, PaymentMethod, Prisma, ShiftType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { findEmployeeByPin, getSessionEmployeeId, assertSessionEmployee, SessionExpiredError } from "@/lib/session";
import { hasPermission } from "@/lib/permissions";
import { getBusinessSettings } from "@/lib/settings";
import { getShiftReturnsSummary } from "@/lib/shift-returns";

// -----------------------------------------------------------------------
// Doble confirmación (apertura y cierre): el PIN debe pertenecer a un
// empleado activo DISTINTO de quien cuenta la caja, y al menos uno de los
// dos debe tener el permiso correspondiente (CAJA_ABRIR/CAJA_CERRAR) —
// el criterio del schema: "preferentemente gerente, pero puede ser
// cualquier otro empleado si el gerente no está disponible". Antes se
// exigía el permiso a quien autoriza, así que una administradora que abría
// su propio turno con un barista de testigo siempre era rechazada.
// -----------------------------------------------------------------------
async function verifyConfirmingEmployee(
  pin: string,
  cashierId: string,
  branchId: string,
  permission: Permission
) {
  const employee = await findEmployeeByPin(pin);
  if (!employee) {
    throw new Error("PIN de confirmación incorrecto.");
  }
  if (employee.id === cashierId) {
    throw new Error("La confirmación debe ser de un empleado distinto.");
  }
  const [cashierCan, confirmerCan] = await Promise.all([
    hasPermission(cashierId, branchId, permission),
    hasPermission(employee.id, branchId, permission),
  ]);
  if (!cashierCan && !confirmerCan) {
    const action = permission === "CAJA_ABRIR" ? "abrir" : "cerrar";
    throw new Error(
      `Ni tú ni ${employee.name} tienen permiso para ${action} caja. Uno de los dos debe ser gerente o administrador.`
    );
  }
  return employee;
}

export type OpenShiftInput = {
  branchId: string;
  cashierId: string;
  type: ShiftType;
  openingCash: number;
  confirmingPin: string;
};

export const openShift = safeAction(async function openShift(input: OpenShiftInput) {
  await assertSessionEmployee(input.cashierId);
  // El navegador ya lo impide con min=0, pero el servidor no debe confiar
  // en eso (QA-022).
  assertMoney(input.openingCash, "El fondo de caja inicial", { max: 100_000 });

  const existing = await prisma.shift.findFirst({
    where: { branchId: input.branchId, status: "ABIERTO" },
  });
  if (existing) {
    throw new Error("Ya hay un turno abierto en esta sucursal.");
  }

  const confirmingEmployee = await verifyConfirmingEmployee(
    input.confirmingPin,
    input.cashierId,
    input.branchId,
    "CAJA_ABRIR"
  );

  const shift = await prisma.shift.create({
    data: {
      branchId: input.branchId,
      cashierId: input.cashierId,
      type: input.type,
      openingCash: input.openingCash,
      status: "ABIERTO",
      openingConfirmedById: confirmingEmployee.id,
      openingConfirmedAt: new Date(),
    },
  });
  await recordAudit({
    action: "caja.abrir",
    actorId: confirmingEmployee.id,
    summary: `Abrió turno con fondo de $${input.openingCash.toFixed(2)}`,
    entityType: "Shift",
    entityId: shift.id,
    branchId: input.branchId,
    details: { fondo: input.openingCash, cajero: input.cashierId, tipo: input.type },
  });

  revalidatePath("/pos");
  revalidatePath("/caja");
  return shift;
});

async function computeExpectedCash(
  tx: Prisma.TransactionClient,
  shiftId: string,
  openingCash: number
) {
  const [sales, cashSales, paymentsByMethodRows, retiros, ingresos] = await Promise.all([
    tx.sale.aggregate({
      where: { shiftId, status: "COMPLETADA" },
      _sum: { total: true, tipAmount: true },
    }),
    tx.salePayment.aggregate({
      where: { method: "EFECTIVO", sale: { shiftId, status: "COMPLETADA" } },
      _sum: { amount: true },
    }),
    tx.salePayment.groupBy({
      by: ["method"],
      where: { sale: { shiftId, status: "COMPLETADA" } },
      _sum: { amount: true, tipAmount: true },
    }),
    // Retiros normales; los reembolsos en efectivo de devoluciones van aparte.
    tx.cashMovement.aggregate({
      where: { shiftId, type: "RETIRO", saleReturnId: null },
      _sum: { amount: true },
    }),
    tx.cashMovement.aggregate({
      where: { shiftId, type: "INGRESO" },
      _sum: { amount: true },
    }),
  ]);

  const returns = await getShiftReturnsSummary(tx, shiftId);
  const cashSalesTotal = cashSales._sum.amount?.toNumber() ?? 0;
  const retirosTotal = retiros._sum.amount?.toNumber() ?? 0;
  const ingresosTotal = ingresos._sum.amount?.toNumber() ?? 0;

  const paymentsByMethod: Record<PaymentMethod, number> = { EFECTIVO: 0, TARJETA: 0, TRANSFERENCIA: 0, VALE: 0 };
  // Propinas por método — las de tarjeta/transferencia no están en la
  // caja y normalmente se le pagan al personal en efectivo.
  const tipsByMethod: Record<PaymentMethod, number> = { EFECTIVO: 0, TARJETA: 0, TRANSFERENCIA: 0, VALE: 0 };
  for (const row of paymentsByMethodRows) {
    paymentsByMethod[row.method] = row._sum.amount?.toNumber() ?? 0;
    tipsByMethod[row.method] = row._sum.tipAmount?.toNumber() ?? 0;
  }

  return {
    salesTotal: sales._sum.total?.toNumber() ?? 0,
    tipsTotal: sales._sum.tipAmount?.toNumber() ?? 0,
    tipsByMethod,
    cashSalesTotal,
    paymentsByMethod,
    retirosTotal,
    ingresosTotal,
    refundsByMethod: returns.refundsByMethod,
    refundsTotal: returns.refundsTotal,
    returnsCount: returns.returnsCount,
    expectedCash: openingCash + cashSalesTotal - retirosTotal - returns.refundsByMethod.EFECTIVO + ingresosTotal,
  };
}

export const previewShiftClose = safeAction(async function previewShiftClose(shiftId: string) {
  // Expone el efectivo esperado del turno: solo a quien lo cierra (cajero
  // del turno) o a quien puede autorizar cierres. La pantalla lo pide hasta
  // después de registrar el conteo (corte ciego, close-shift-dialog.tsx).
  const employeeId = await getSessionEmployeeId();
  if (!employeeId) {
    throw new SessionExpiredError("Necesitas iniciar sesión para ver el corte de caja.");
  }
  const shift = await prisma.shift.findUniqueOrThrow({ where: { id: shiftId } });
  if (shift.cashierId !== employeeId && !(await hasPermission(employeeId, shift.branchId, "CAJA_CERRAR"))) {
    throw new Error("Solo el cajero del turno o un gerente pueden ver el corte de caja.");
  }
  const openingCash = shift.openingCash.toNumber();
  const summary = await computeExpectedCash(prisma, shiftId, openingCash);
  return { openingCash, ...summary };
});

export type CloseShiftInput = {
  shiftId: string;
  cashierId: string;
  closingCash: number;
  differenceReason?: string;
  confirmingPin: string;
};

export const closeShift = safeAction(async function closeShift(input: CloseShiftInput) {
  await assertSessionEmployee(input.cashierId);
  if (typeof input.closingCash !== "number") throw new Error("Captura el efectivo contado.");
  assertMoney(input.closingCash, "El efectivo contado", { max: 1_000_000 });

  await prisma.$transaction(async (tx) => {
    const shift = await tx.shift.findUnique({ where: { id: input.shiftId } });
    if (!shift || shift.status !== "ABIERTO") {
      throw new Error("No hay un turno abierto válido para cerrar.");
    }

    // Cuentas de Mesa dejadas abiertas (ver actions/pos.ts openTab) —
    // hay que cobrarlas o decidir qué hacer con ellas antes de cerrar el
    // turno, no se pueden arrastrar a otro turno en silencio.
    const openTabsCount = await tx.sale.count({ where: { shiftId: input.shiftId, status: "ABIERTA" } });
    if (openTabsCount > 0) {
      throw new Error(
        `Hay ${openTabsCount === 1 ? "1 cuenta abierta" : `${openTabsCount} cuentas abiertas`} sin cobrar en este turno — cóbralas o anúlalas (Caja → Ventas del turno) antes de cerrar el turno.`
      );
    }

    const openingCash = shift.openingCash.toNumber();
    const { expectedCash } = await computeExpectedCash(tx, input.shiftId, openingCash);
    const cashDifference = input.closingCash - expectedCash;

    const { cashDifferenceTolerance } = await getBusinessSettings();
    if (Math.abs(cashDifference) > cashDifferenceTolerance + 0.005 && !input.differenceReason?.trim()) {
      throw new Error(
        "Hay una diferencia entre el efectivo contado y el esperado — captura el motivo."
      );
    }

    const confirmingEmployee = await verifyConfirmingEmployee(
      input.confirmingPin,
      input.cashierId,
      shift.branchId,
      "CAJA_CERRAR"
    );

    await tx.shift.update({
      where: { id: input.shiftId },
      data: {
        status: "CERRADO",
        closedAt: new Date(),
        closingCash: input.closingCash,
        expectedCash,
        cashDifference,
        differenceReason: input.differenceReason?.trim() || null,
        cashierConfirmedAt: new Date(),
        closingConfirmedById: confirmingEmployee.id,
        closingConfirmedAt: new Date(),
      },
    });
    const diff = Math.round(cashDifference * 100) / 100;
    await recordAudit(
      {
        action: "caja.cerrar",
        actorId: confirmingEmployee.id,
        summary:
          diff === 0
            ? `Cerró turno sin diferencia (contó $${input.closingCash.toFixed(2)})`
            : `Cerró turno con diferencia de ${diff > 0 ? "+" : "−"}$${Math.abs(diff).toFixed(2)}${input.differenceReason?.trim() ? `: ${input.differenceReason.trim()}` : ""}`,
        entityType: "Shift",
        entityId: input.shiftId,
        branchId: shift.branchId,
        details: { contado: input.closingCash, esperado: expectedCash, diferencia: diff, cajero: input.cashierId },
      },
      tx
    );
  });

  // Sin revalidatePath: cualquier revalidación dentro de una acción hace
  // que Next vuelva a pintar la página actual en la misma respuesta, y Caja
  // cambiaba a "Abrir turno" antes de ver "Imprimir corte de caja". El
  // diálogo refresca la página al cerrarse (close-shift-dialog.tsx); el POS
  // es dinámico y se vuelve a pedir al entrar.
});
