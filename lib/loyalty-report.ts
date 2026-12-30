import "server-only";
import { prisma } from "./prisma";
import { DEFAULT_BRANCH_ID } from "./constants";
import { WELCOME_COUPON_PREFIX } from "./welcome-coupon";
import { budgetRows, type BudgetRow, type LoyaltyBudget } from "./loyalty-budget-shared";

// Reporte de lealtad (Reportes → Lealtad): cuánto se vendió, cuántos puntos
// se generaron y canjearon, cuánto se debe en puntos, cupones emitidos y
// usados, y cuánto costaron las recompensas contra el presupuesto.
//
// - Ventas: cobradas (no anuladas) del periodo, menos sus devoluciones, sin
//   propinas (mismo criterio que Estadísticas).
// - Puntos: movimientos del saldo canjeable del periodo. Los de ventas
//   anuladas no cuentan; las devoluciones restan lo generado. El saldo
//   inicial recalculado y los ajustes no son "generados" en el periodo.
// - Cupones emitidos: por la fecha del nivel o cumpleaños que los dio, o del
//   alta del cliente para la bienvenida.
// - Cupones usados y su costo: descuento de las ventas del periodo que los
//   usaron.

export type CouponKind = "bienvenida" | "cumpleanos" | "niveles";

export const COUPON_KIND_LABELS: Record<CouponKind, string> = {
  bienvenida: "Bienvenida",
  cumpleanos: "Cumpleaños",
  niveles: "Niveles",
};

export type LoyaltyReport = {
  salesTotal: number;
  salesCount: number;
  pointValue: number;
  pointsGenerated: number;
  pointsGeneratedValue: number;
  pointsRedeemed: number;
  pointsRedeemedValue: number;
  // Saldo por canjear hoy (no depende del periodo).
  pendingPoints: number;
  pendingValue: number;
  pendingCustomers: number;
  coupons: { kind: CouponKind; issued: number; used: number; cost: number }[];
  couponsIssued: number;
  couponsUsed: number;
  couponsCost: number;
  // Puntos canjeados + cupones usados.
  rewardsCost: number;
  rewardsPercent: number | null;
  budget: BudgetRow[];
};

const round2 = (n: number) => Math.round(n * 100) / 100;

export async function getLoyaltyReport(from: Date, to: Date, budget: LoyaltyBudget): Promise<LoyaltyReport> {
  const range = { gte: from, lte: to };
  const [branch, sales, refunds, wallet, balances, tierGrants, birthdayGrants, welcomeIssued, couponSales] = await Promise.all([
    prisma.branch.findUnique({ where: { id: DEFAULT_BRANCH_ID }, select: { loyaltyPointValue: true } }),
    prisma.sale.aggregate({
      where: { branchId: DEFAULT_BRANCH_ID, status: "COMPLETADA", createdAt: range },
      _sum: { total: true },
      _count: true,
    }),
    prisma.saleReturn.aggregate({
      where: { sale: { branchId: DEFAULT_BRANCH_ID, status: "COMPLETADA", createdAt: range } },
      _sum: { refundAmount: true },
    }),
    prisma.loyaltyWalletEntry.groupBy({
      by: ["reason"],
      where: {
        createdAt: range,
        reason: { in: ["GANADO", "CANJE", "DEVOLUCION"] },
        sale: { status: "COMPLETADA" },
      },
      _sum: { points: true, amount: true },
    }),
    prisma.loyaltyBalance.aggregate({
      where: { program: { in: ["CAFE", "PET_SHOP"] }, available: { gt: 0 } },
      _sum: { available: true },
    }),
    prisma.loyaltyTierGrant.count({ where: { createdAt: range, discountCodeId: { not: null } } }),
    prisma.birthdayGrant.count({ where: { createdAt: range, discountCodeId: { not: null } } }),
    prisma.discountCode.count({ where: { code: { startsWith: WELCOME_COUPON_PREFIX }, customer: { createdAt: range } } }),
    prisma.sale.findMany({
      where: {
        branchId: DEFAULT_BRANCH_ID,
        status: "COMPLETADA",
        createdAt: range,
        discountCode: { customerId: { not: null } },
      },
      select: {
        discountTotal: true,
        discountCode: {
          select: {
            code: true,
            loyaltyProgram: true,
            birthdayGrant: { select: { id: true } },
            tierGrant: { select: { id: true } },
          },
        },
      },
    }),
  ]);
  const pendingCustomers = await prisma.loyaltyBalance
    .findMany({
      where: { program: { in: ["CAFE", "PET_SHOP"] }, available: { gt: 0 } },
      select: { customerId: true },
      distinct: ["customerId"],
    })
    .then((rows) => rows.length);

  const pointValue = branch?.loyaltyPointValue.toNumber() ?? 1;
  const salesTotal = round2((sales._sum.total?.toNumber() ?? 0) - (refunds._sum.refundAmount?.toNumber() ?? 0));
  const sum = (reason: string) => wallet.find((w) => w.reason === reason)?._sum;
  const pointsGenerated = (sum("GANADO")?.points ?? 0) + (sum("DEVOLUCION")?.points ?? 0);
  // "|| 0": sin canjes, -0 se mostraría como "-0 pts".
  const pointsRedeemed = -(sum("CANJE")?.points ?? 0) || 0;
  const pointsRedeemedValue = round2(Math.abs(sum("CANJE")?.amount?.toNumber() ?? 0));
  const pendingPoints = balances._sum.available ?? 0;

  const used: Record<CouponKind, { used: number; cost: number }> = {
    bienvenida: { used: 0, cost: 0 },
    cumpleanos: { used: 0, cost: 0 },
    niveles: { used: 0, cost: 0 },
  };
  for (const sale of couponSales) {
    const code = sale.discountCode;
    if (!code) continue;
    const kind: CouponKind | null = code.code.startsWith(WELCOME_COUPON_PREFIX)
      ? "bienvenida"
      : code.birthdayGrant
        ? "cumpleanos"
        : code.tierGrant || code.loyaltyProgram
          ? "niveles"
          : null;
    if (!kind) continue; // cupón personal capturado a mano: no es del programa
    used[kind].used += 1;
    used[kind].cost += sale.discountTotal.toNumber();
  }
  const issued: Record<CouponKind, number> = { bienvenida: welcomeIssued, cumpleanos: birthdayGrants, niveles: tierGrants };
  const coupons = (Object.keys(COUPON_KIND_LABELS) as CouponKind[]).map((kind) => ({
    kind,
    issued: issued[kind],
    used: used[kind].used,
    cost: round2(used[kind].cost),
  }));
  const couponsCost = round2(coupons.reduce((s, c) => s + c.cost, 0));
  const rewardsCost = round2(pointsRedeemedValue + couponsCost);
  const pointsGeneratedValue = round2(pointsGenerated * pointValue);

  return {
    salesTotal,
    salesCount: sales._count,
    pointValue,
    pointsGenerated,
    pointsGeneratedValue,
    pointsRedeemed,
    pointsRedeemedValue,
    pendingPoints,
    pendingValue: round2(pendingPoints * pointValue),
    pendingCustomers,
    coupons,
    couponsIssued: coupons.reduce((s, c) => s + c.issued, 0),
    couponsUsed: coupons.reduce((s, c) => s + c.used, 0),
    couponsCost,
    rewardsCost,
    rewardsPercent: salesTotal > 0 ? round2((rewardsCost / salesTotal) * 100) : null,
    budget: budgetRows(
      salesTotal,
      {
        points: pointsGeneratedValue,
        welcome: used.bienvenida.cost,
        rewards: used.cumpleanos.cost + used.niveles.cost,
      },
      budget
    ),
  };
}
