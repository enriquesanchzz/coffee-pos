import type { PaymentMethod, Prisma } from "@prisma/client";
import type { prisma } from "./prisma";

type Db = Prisma.TransactionClient | typeof prisma;

// Devoluciones hechas en un turno (corte de caja): cuánto se reembolsó y
// cómo. Las de efectivo ya salieron de la caja como RETIRO ligado a la
// devolución (CashMovement.saleReturnId), así que el corte las separa de los
// retiros normales.
export async function getShiftReturnsSummary(db: Db, shiftId: string) {
  const rows = await db.saleReturn.groupBy({
    by: ["refundMethod"],
    where: { shiftId },
    _sum: { refundAmount: true },
    _count: { _all: true },
  });
  const refundsByMethod: Record<PaymentMethod, number> = { EFECTIVO: 0, TARJETA: 0, TRANSFERENCIA: 0, VALE: 0 };
  let returnsCount = 0;
  for (const row of rows) {
    refundsByMethod[row.refundMethod] = row._sum.refundAmount?.toNumber() ?? 0;
    returnsCount += row._count._all;
  }
  const refundsTotal = Object.values(refundsByMethod).reduce((sum, n) => sum + n, 0);
  return { refundsByMethod, refundsTotal, returnsCount };
}
