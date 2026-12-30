import "server-only";
import { prisma } from "./prisma";
import { DEFAULT_BRANCH_ID } from "./constants";
import { saleFolio } from "./folio";
import { dbDateToKey, monthRange } from "./expense-shared";
import { zonedDateKey, zonedEndOfDay, zonedStartOfDay } from "./time";
import { buildDayRows, RECONCILED_METHODS, summarizeRows, type DayInput, type ReconciledMethod } from "./reconciliation-shared";

// Lo que el sistema cobró con tarjeta o transferencia ese día, menos lo que
// se reembolsó por el mismo medio (devoluciones). Las ventas anuladas no
// cuentan. El día es el de la venta, en la zona de la sucursal.
export async function getExpectedByDay(fromKey: string, toKey: string): Promise<DayInput[]> {
  const from = zonedStartOfDay(fromKey);
  const to = zonedEndOfDay(toKey);
  const [payments, refunds, abonos, online, onlineRefunds] = await Promise.all([
    prisma.salePayment.findMany({
      where: {
        method: { in: [...RECONCILED_METHODS] },
        sale: { branchId: DEFAULT_BRANCH_ID, status: "COMPLETADA", createdAt: { gte: from, lte: to } },
      },
      select: { method: true, amount: true, sale: { select: { createdAt: true } } },
    }),
    prisma.saleReturn.findMany({
      where: { branchId: DEFAULT_BRANCH_ID, refundMethod: { in: [...RECONCILED_METHODS] }, createdAt: { gte: from, lte: to } },
      select: { refundMethod: true, refundAmount: true, createdAt: true },
    }),
    // Abonos de apartados con tarjeta o transferencia (lib/layaways.ts): el
    // dinero llega el día del abono, no el de la entrega.
    prisma.layawayPayment.findMany({
      where: { method: { in: [...RECONCILED_METHODS] }, shift: { branchId: DEFAULT_BRANCH_ID }, createdAt: { gte: from, lte: to } },
      select: { method: true, amount: true, createdAt: true },
    }),
    // Pagos en línea con Clip (lib/online-payments.ts): con tarjeta, el día
    // en que se pagaron; la venta del pedido se cobra después con su vale.
    prisma.onlinePayment.findMany({ where: { paidAt: { gte: from, lte: to } }, select: { amount: true, paidAt: true } }),
    prisma.onlinePayment.findMany({ where: { refundedAt: { gte: from, lte: to } }, select: { amount: true, refundedAt: true } }),
  ]);

  const days = new Map<string, DayInput>();
  const day = (date: string, method: ReconciledMethod) => {
    const key = `${date}|${method}`;
    let entry = days.get(key);
    if (!entry) {
      entry = { date, method, charged: 0, refunded: 0, payments: 0 };
      days.set(key, entry);
    }
    return entry;
  };
  for (const p of payments) {
    const entry = day(zonedDateKey(p.sale.createdAt), p.method as ReconciledMethod);
    entry.charged += p.amount.toNumber();
    entry.payments += 1;
  }
  for (const a of abonos) {
    const entry = day(zonedDateKey(a.createdAt), a.method as ReconciledMethod);
    entry.charged += a.amount.toNumber();
    entry.payments += 1;
  }
  for (const o of online) {
    const entry = day(zonedDateKey(o.paidAt!), "TARJETA");
    entry.charged += o.amount.toNumber();
    entry.payments += 1;
  }
  for (const o of onlineRefunds) {
    day(zonedDateKey(o.refundedAt!), "TARJETA").refunded += o.amount.toNumber();
  }
  for (const r of refunds) {
    day(zonedDateKey(r.createdAt), r.refundMethod as ReconciledMethod).refunded += r.refundAmount.toNumber();
  }
  return [...days.values()].map((d) => ({ ...d, charged: Math.round(d.charged * 100) / 100, refunded: Math.round(d.refunded * 100) / 100 }));
}

export async function getExpectedForDay(dateKey: string, method: ReconciledMethod) {
  const rows = await getExpectedByDay(dateKey, dateKey);
  const row = rows.find((r) => r.method === method);
  return row ? Math.round((row.charged - row.refunded) * 100) / 100 : 0;
}

export async function getReconciliationMonth(month: string) {
  const { from, to } = monthRange(month);
  const today = zonedDateKey(new Date());
  const last = to < today ? to : today;
  const [days, saved, transfers] = await Promise.all([
    from <= last ? getExpectedByDay(from, last) : Promise.resolve([]),
    prisma.paymentReconciliation.findMany({
      where: { branchId: DEFAULT_BRANCH_ID, date: { gte: new Date(`${from}T00:00:00Z`), lte: new Date(`${to}T00:00:00Z`) } },
      include: { reconciledBy: { select: { name: true } } },
    }),
    prisma.salePayment.findMany({
      where: {
        method: "TRANSFERENCIA",
        sale: { branchId: DEFAULT_BRANCH_ID, status: "COMPLETADA", createdAt: { gte: zonedStartOfDay(from), lte: zonedEndOfDay(to) } },
      },
      orderBy: { sale: { createdAt: "desc" } },
      take: 300,
      select: {
        id: true,
        amount: true,
        note: true,
        verifiedAt: true,
        verifiedBy: { select: { name: true } },
        sale: { select: { id: true, createdAt: true, customer: { select: { name: true } } } },
      },
    }),
  ]);

  const rows = buildDayRows(
    days,
    saved.map((r) => ({
      date: dbDateToKey(r.date),
      method: r.method as ReconciledMethod,
      expected: r.expected.toNumber(),
      received: r.received.toNumber(),
      fee: r.fee.toNumber(),
      note: r.note,
      by: r.reconciledBy?.name ?? null,
    }))
  );

  return {
    rows,
    summary: {
      TARJETA: summarizeRows(rows.filter((r) => r.method === "TARJETA")),
      TRANSFERENCIA: summarizeRows(rows.filter((r) => r.method === "TRANSFERENCIA")),
    },
    transfers: transfers.map((t) => ({
      id: t.id,
      saleId: t.sale.id,
      folio: saleFolio(t.sale.id),
      createdAt: t.sale.createdAt,
      amount: t.amount.toNumber(),
      note: t.note,
      customer: t.sale.customer?.name ?? null,
      verifiedAt: t.verifiedAt,
      verifiedBy: t.verifiedBy?.name ?? null,
    })),
    unverifiedTransfers: transfers.filter((t) => !t.verifiedAt).length,
  };
}
