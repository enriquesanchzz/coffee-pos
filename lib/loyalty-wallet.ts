import type { BusinessUnit, LoyaltyProgram, Prisma, PrismaClient } from "@prisma/client";
import { Prisma as PrismaNS } from "@prisma/client";
import { DEFAULT_BRANCH_ID } from "./constants";
import { creditExpiry, expireCustomerPoints, EXPIRY_NOTE, nextExpiries } from "./loyalty-expiry";
import {
  effectiveEarnPercent,
  quoteRedemption,
  redemptionTotal,
  type RedeemConfig,
  type RedeemLine,
  type RedeemQuote,
} from "./loyalty-redeem-shared";

// Saldo canjeable de lealtad (LoyaltyBalance.available + LoyaltyWalletEntry).
// Aparte del progreso de nivel (LoyaltyBalance.points): usar puntos no baja
// de nivel. Cada negocio tiene su saldo y solo paga sus propias líneas,
// también en modo GLOBAL (el modo solo decide los niveles).
//
// Todo movimiento queda en LoyaltyWalletEntry y se hace con el cliente
// bloqueado (lockCustomer) dentro de la transacción de la venta.

type Tx = Prisma.TransactionClient;
type Db = Tx | PrismaClient;

const UNITS: BusinessUnit[] = ["CAFE", "PET_SHOP"];

export async function loadRedeemConfig(db: Db): Promise<RedeemConfig> {
  const b = await db.branch.findUnique({
    where: { id: DEFAULT_BRANCH_ID },
    select: {
      loyaltyPointValue: true,
      loyaltyRedeemEnabledCafe: true,
      loyaltyRedeemEnabledPetShop: true,
      loyaltyRedeemMinCafe: true,
      loyaltyRedeemMinPetShop: true,
      loyaltyRedeemPercentCafe: true,
      loyaltyRedeemPercentPetShop: true,
      loyaltyRedeemMaxCafe: true,
      loyaltyRedeemMaxPetShop: true,
    },
  });
  return {
    pointValue: b?.loyaltyPointValue.toNumber() ?? 1,
    rules: {
      CAFE: {
        enabled: b?.loyaltyRedeemEnabledCafe ?? true,
        minPurchase: b?.loyaltyRedeemMinCafe.toNumber() ?? 200,
        maxPercent: b?.loyaltyRedeemPercentCafe ?? 5,
        maxAmount: b?.loyaltyRedeemMaxCafe.toNumber() ?? 100,
      },
      PET_SHOP: {
        enabled: b?.loyaltyRedeemEnabledPetShop ?? true,
        minPurchase: b?.loyaltyRedeemMinPetShop.toNumber() ?? 200,
        maxPercent: b?.loyaltyRedeemPercentPetShop ?? 5,
        maxAmount: b?.loyaltyRedeemMaxPetShop.toNumber() ?? 100,
      },
    },
  };
}

export async function availablePoints(db: Db, customerId: string): Promise<Record<BusinessUnit, number>> {
  const rows = await db.loyaltyBalance.findMany({
    where: { customerId, program: { in: UNITS } },
    select: { program: true, available: true },
  });
  return {
    CAFE: rows.find((r) => r.program === "CAFE")?.available ?? 0,
    PET_SHOP: rows.find((r) => r.program === "PET_SHOP")?.available ?? 0,
  };
}

// % de puntos de cada variante (producto, si no su categoría).
export async function earnPercentByVariant(db: Db, variantIds: (string | null)[]): Promise<Map<string, number>> {
  const ids = [...new Set(variantIds.filter((id): id is string => !!id))];
  if (ids.length === 0) return new Map();
  const variants = await db.productVariant.findMany({
    where: { id: { in: ids } },
    select: { id: true, product: { select: { loyaltyEarnPercent: true, category: { select: { loyaltyEarnPercent: true } } } } },
  });
  return new Map(variants.map((v) => [v.id, effectiveEarnPercent(v.product.loyaltyEarnPercent, v.product.category.loyaltyEarnPercent)]));
}

export type RedeemableLineInput = {
  productVariantId: string | null;
  businessUnit: BusinessUnit;
  lineTotal: PrismaNS.Decimal | number;
  discountable: boolean;
};

export async function toRedeemLines(db: Db, lines: RedeemableLineInput[]): Promise<RedeemLine[]> {
  const percents = await earnPercentByVariant(db, lines.map((l) => l.productVariantId));
  return lines.map((l) => ({
    unit: l.businessUnit,
    amount: typeof l.lineTotal === "number" ? l.lineTotal : l.lineTotal.toNumber(),
    discountable: l.discountable,
    earnPercent: l.productVariantId ? percents.get(l.productVariantId) ?? 100 : 100,
  }));
}

export async function quoteForCustomer(db: Db, customerId: string, lines: RedeemableLineInput[]): Promise<RedeemQuote[]> {
  const [config, available, redeemLines] = await Promise.all([
    loadRedeemConfig(db),
    availablePoints(db, customerId),
    toRedeemLines(db, lines),
  ]);
  return quoteRedemption(redeemLines, available, config);
}

// Canje al cobrar (createSale / closeTab), con el cliente ya bloqueado: el
// servidor recalcula los topes con el saldo de este momento; lo que diga el
// navegador no cuenta. Regresa el descuento total; los movimientos CANJE se
// escriben con recordRedemption ya que existe la venta.
export async function computeRedemption(tx: Tx, customerId: string, lines: RedeemableLineInput[]) {
  const quotes = (await quoteForCustomer(tx, customerId, lines)).filter((q) => q.points > 0);
  if (quotes.length === 0) {
    const all = await quoteForCustomer(tx, customerId, lines);
    throw new Error(all.find((q) => q.reason)?.reason ?? "Esta cuenta no tiene productos que se puedan pagar con puntos.");
  }
  return { quotes, ...redemptionTotal(quotes) };
}

// Canje de puntos en un cobro: nunca junto con cupón o descuento manual, y
// solo con cliente. Los topes se calculan aquí, con el saldo bloqueado.
export async function redemptionForSale(
  tx: Tx,
  input: { redeemPoints?: boolean; discountCodeId?: string; manualDiscount?: unknown },
  customerId: string | null | undefined,
  lines: RedeemableLineInput[]
) {
  if (!input.redeemPoints) return null;
  if (input.discountCodeId || input.manualDiscount) {
    throw new Error("Los puntos no se combinan con cupones ni descuentos: elige uno.");
  }
  if (!customerId) throw new Error("Elige al cliente para usar sus puntos.");
  // Con el cliente ya bloqueado: lo vencido no se puede usar.
  await expireCustomerPoints(tx, customerId);
  return computeRedemption(tx, customerId, lines);
}

export async function recordRedemption(tx: Tx, saleId: string, customerId: string, quotes: RedeemQuote[]) {
  for (const q of quotes) {
    // Condicional: dos cajas cobrando a la vez no gastan el mismo saldo.
    const { count } = await tx.loyaltyBalance.updateMany({
      where: { customerId, program: q.unit, available: { gte: q.points } },
      data: { available: { decrement: q.points } },
    });
    if (count === 0) throw new Error("El saldo de puntos cambió. Vuelve a intentarlo.");
    await tx.loyaltyWalletEntry.create({
      data: { customerId, program: q.unit, points: -q.points, amount: q.amount, reason: "CANJE", saleId },
    });
  }
}

// Pesos pagados con puntos en una venta, por negocio.
export async function saleRedemptionByUnit(db: Db, saleId: string): Promise<Record<BusinessUnit, number>> {
  const rows = await db.loyaltyWalletEntry.findMany({ where: { saleId, reason: "CANJE" }, select: { program: true, amount: true } });
  const result: Record<BusinessUnit, number> = { CAFE: 0, PET_SHOP: 0 };
  for (const row of rows) if (row.program === "CAFE" || row.program === "PET_SHOP") result[row.program] += row.amount.toNumber();
  return result;
}

async function move(tx: Tx, customerId: string, program: LoyaltyProgram, points: number) {
  await tx.loyaltyBalance.upsert({
    where: { customerId_program: { customerId, program } },
    create: { customerId, program, available: points },
    update: { available: { increment: points } },
  });
}

// Puntos ganados en una compra al saldo canjeable. Idempotente por venta y
// cliente (el cambio de cliente de una venta cobrada revierte y vuelve a dar).
export async function creditSaleWallet(tx: Tx, saleId: string, customerId: string, earned: Record<BusinessUnit, number>) {
  const done = await tx.loyaltyWalletEntry.findMany({ where: { saleId, customerId, reason: { in: ["GANADO", "CANCELACION"] } } });
  const net = done.filter((e) => e.reason === "GANADO").length > 0 && done.filter((e) => e.reason === "CANCELACION").length === 0;
  if (net) return;
  const expiresAt = await creditExpiry(tx);
  for (const unit of UNITS) {
    if (earned[unit] <= 0) continue;
    await move(tx, customerId, unit, earned[unit]);
    await tx.loyaltyWalletEntry.create({ data: { customerId, program: unit, points: earned[unit], reason: "GANADO", saleId, expiresAt } });
  }
}

function sumBy(entries: { program: LoyaltyProgram; points: number }[], program: LoyaltyProgram) {
  return entries.filter((e) => e.program === program).reduce((s, e) => s + e.points, 0);
}

// Anulación o devolución total: se quitan los puntos ganados (lo que quede
// después de devoluciones parciales) y se regresan los usados. Idempotente:
// después de esto la suma de movimientos de la venta es 0.
export async function revertSaleWallet(tx: Tx, saleId: string, customerId: string) {
  const entries = await tx.loyaltyWalletEntry.findMany({ where: { saleId, customerId } });
  for (const unit of UNITS) {
    const net = sumBy(entries, unit);
    if (net === 0) continue;
    await move(tx, customerId, unit, -net);
    // Los puntos usados que regresan cuentan sus días otra vez.
    const expiresAt = -net > 0 ? await creditExpiry(tx) : null;
    await tx.loyaltyWalletEntry.create({ data: { customerId, program: unit, points: -net, reason: "CANCELACION", saleId, expiresAt } });
  }
}

// Devolución parcial: se quitan los puntos ganados en proporción a lo
// reembolsado (acumulado), hacia arriba para no regalar puntos. Los puntos
// usados no regresan: el reembolso ya se calcula sobre lo cobrado.
export async function deductReturnWallet(tx: Tx, saleId: string, customerId: string, refundedRatio: number) {
  const entries = await tx.loyaltyWalletEntry.findMany({ where: { saleId, customerId, reason: { in: ["GANADO", "DEVOLUCION"] } } });
  const ratio = Math.min(1, Math.max(0, refundedRatio));
  for (const unit of UNITS) {
    const earned = entries.filter((e) => e.program === unit && e.reason === "GANADO").reduce((s, e) => s + e.points, 0);
    if (earned <= 0) continue;
    const already = -entries.filter((e) => e.program === unit && e.reason === "DEVOLUCION").reduce((s, e) => s + e.points, 0);
    const target = Math.min(earned, Math.ceil(earned * ratio - 1e-9));
    const take = target - already;
    if (take <= 0) continue;
    await move(tx, customerId, unit, -take);
    await tx.loyaltyWalletEntry.create({ data: { customerId, program: unit, points: -take, reason: "DEVOLUCION", saleId } });
  }
}

// ---------------------------------------------------------------------
// Lectura (Caja, perfil del cliente).

export type WalletSummary = {
  pointValue: number;
  // expiresNext: los puntos que vencen primero y cuándo (ISO); null = no
  // vencen o no hay saldo (lib/loyalty-expiry.ts).
  units: { unit: BusinessUnit; points: number; value: number; expiresNext: { points: number; date: string } | null }[];
};

export async function getWalletSummary(db: Db, customerId: string): Promise<WalletSummary> {
  const [config, available, expiries] = await Promise.all([
    loadRedeemConfig(db),
    availablePoints(db, customerId),
    nextExpiries(db, customerId),
  ]);
  return {
    pointValue: config.pointValue,
    units: UNITS.map((unit) => {
      const next = expiries[unit];
      return {
        unit,
        points: available[unit],
        value: Math.round(available[unit] * config.pointValue * 100) / 100,
        expiresNext: next && next.points > 0 ? { points: next.points, date: next.date.toISOString() } : null,
      };
    }),
  };
}

export const WALLET_REASON_LABELS: Record<string, string> = {
  GANADO: "Ganados en compra",
  CANJE: "Usados en compra",
  CANCELACION: "Compra anulada",
  DEVOLUCION: "Devolución",
  RECALCULO: "Saldo inicial",
  // AJUSTE con nota VENCIMIENTO (lib/loyalty-expiry.ts): ver walletEntryLabel.
  AJUSTE: "Ajuste",
};

// Etiqueta de un movimiento del saldo (los vencidos se guardan como AJUSTE).
// Los de un pedido en línea llevan "Pedido <folio>" en la nota
// (lib/online-order-points.ts).
export function walletEntryLabel(entry: { reason: string; note: string | null; saleId?: string | null }): string {
  if (entry.reason === "AJUSTE" && entry.note === EXPIRY_NOTE) return "Vencidos";
  const folio = entry.note?.match(/^Pedido (\S+)$/)?.[1];
  if (folio && entry.reason === "CANJE") return `Usados en el pedido ${folio}`;
  if (folio && entry.reason === "CANCELACION" && !entry.saleId) return `Regresaron del pedido ${folio}`;
  return WALLET_REASON_LABELS[entry.reason] ?? entry.reason;
}
