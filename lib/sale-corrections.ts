import "server-only";
import type { PaymentMethod, Prisma, SaleCorrectionKind } from "@prisma/client";
import { prisma } from "./prisma";
import { customerCorrectionBlock, paymentCorrectionBlock, paymentLineBlock, type CorrectionContext } from "./sale-corrections-shared";

type Db = typeof prisma | Prisma.TransactionClient;

// Lo que decide si una venta se puede corregir (lib/sale-corrections-shared.ts).
export async function loadCorrectionContext(db: Db, saleId: string) {
  const sale = await db.sale.findUnique({
    where: { id: saleId },
    include: {
      shift: { select: { status: true } },
      discountCode: { select: { customerId: true } },
      onlineOrder: { select: { id: true } },
      _count: { select: { returns: true } },
      payments: { orderBy: { id: "asc" } },
      customer: { select: { id: true, name: true, phone: true } },
    },
  });
  if (!sale) return null;
  const ctx: CorrectionContext = {
    status: sale.status,
    shiftOpen: sale.shift.status === "ABIERTO",
    returns: sale._count.returns,
    fromOnlineOrder: !!sale.onlineOrder,
    // Cupón personal o puntos del cliente: eran suyos, no se pasan a otro.
    usedCustomerCoupon: !!sale.discountCode?.customerId || sale.pointsRedeemed > 0,
  };
  return { sale, ctx };
}

export type SaleCorrectionView = {
  paymentBlock: string | null;
  customerBlock: string | null;
  payments: { id: string; method: PaymentMethod; amount: number; tip: number; note: string | null; block: string | null }[];
  customer: { id: string; name: string; phone: string | null } | null;
  history: { id: string; kind: SaleCorrectionKind; summary: string; reason: string; employeeName: string | null; createdAt: string }[];
};

export async function getSaleCorrectionView(saleId: string): Promise<SaleCorrectionView | null> {
  const [loaded, history] = await Promise.all([
    loadCorrectionContext(prisma, saleId),
    prisma.saleCorrection.findMany({
      where: { saleId },
      orderBy: { createdAt: "asc" },
      include: { employee: { select: { name: true } } },
    }),
  ]);
  if (!loaded) return null;
  const { sale, ctx } = loaded;
  return {
    paymentBlock: paymentCorrectionBlock(ctx),
    customerBlock: customerCorrectionBlock(ctx),
    payments: sale.payments.map((p) => ({
      id: p.id,
      method: p.method,
      amount: p.amount.toNumber(),
      tip: p.tipAmount.toNumber(),
      note: p.note,
      block: paymentLineBlock({ method: p.method, verified: p.verifiedAt !== null }),
    })),
    customer: sale.customer,
    history: history.map((h) => ({
      id: h.id,
      kind: h.kind,
      summary: h.summary,
      reason: h.reason,
      employeeName: h.employee?.name ?? null,
      createdAt: h.createdAt.toISOString(),
    })),
  };
}
