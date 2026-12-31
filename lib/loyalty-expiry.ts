import type { BusinessUnit, Prisma, PrismaClient } from "@prisma/client";
import { DEFAULT_BRANCH_ID } from "./constants";
import { prisma } from "./prisma";

// Vencimiento de los puntos canjeables (decisión del dueño, 30/12/2026).
//
// Cada movimiento que suma puntos (compra, saldo inicial, venta anulada que
// regresa puntos usados) guarda su expiresAt: loyaltyPointsValidDays días
// después (90; 0 = no vencen). Se gastan primero los más viejos, así que el
// saldo que queda siempre es lo más nuevo: si el saldo pasa de la suma de los
// movimientos que aún no vencen, esa diferencia es de puntos vencidos y se
// quita. No hace falta llevar lotes.
//
// El vencimiento se guarda como AJUSTE con nota VENCIMIENTO (no como un valor
// nuevo del enum): una versión anterior de la app lo sigue leyendo.

type Tx = Prisma.TransactionClient;
type Db = Tx | PrismaClient;

export const EXPIRY_NOTE = "VENCIMIENTO";
const UNITS: BusinessUnit[] = ["CAFE", "PET_SHOP"];
const DAY_MS = 86_400_000;

export async function pointsValidDays(db: Db): Promise<number> {
  const branch = await db.branch.findUnique({ where: { id: DEFAULT_BRANCH_ID }, select: { loyaltyPointsValidDays: true } });
  return Math.max(0, branch?.loyaltyPointsValidDays ?? 90);
}

// Cuándo vencen los puntos que se suman hoy (null = no vencen).
export async function creditExpiry(db: Db, from = new Date()): Promise<Date | null> {
  const days = await pointsValidDays(db);
  return days > 0 ? new Date(from.getTime() + days * DAY_MS) : null;
}

type Lot = { points: number; expiresAt: Date | null; createdAt: Date };

// Vencimiento de un movimiento. Uno sin fecha (escrito por una versión
// anterior) vence a los días configurados desde que se creó.
function lotExpiry(lot: Lot, days: number): Date | null {
  if (lot.expiresAt) return lot.expiresAt;
  return days > 0 ? new Date(lot.createdAt.getTime() + days * DAY_MS) : null;
}

async function freshLots(db: Db, customerId: string, unit: BusinessUnit, now: Date, days: number) {
  const lots = await db.loyaltyWalletEntry.findMany({
    where: { customerId, program: unit, points: { gt: 0 } },
    select: { points: true, expiresAt: true, createdAt: true },
  });
  return lots
    .map((l) => ({ points: l.points, expiresAt: lotExpiry(l, days) }))
    .filter((l) => l.expiresAt === null || l.expiresAt > now);
}

// Quita los puntos vencidos de un cliente. Con el cliente bloqueado
// (lockCustomer) dentro de la transacción. Regresa los puntos quitados.
export async function expireCustomerPoints(tx: Tx, customerId: string, now = new Date()): Promise<number> {
  const days = await pointsValidDays(tx);
  if (days === 0) return 0;
  let total = 0;
  for (const unit of UNITS) {
    const balance = await tx.loyaltyBalance.findUnique({
      where: { customerId_program: { customerId, program: unit } },
      select: { available: true },
    });
    if (!balance || balance.available <= 0) continue;
    const fresh = (await freshLots(tx, customerId, unit, now, days)).reduce((s, l) => s + l.points, 0);
    const expired = balance.available - fresh;
    if (expired <= 0) continue;
    const { count } = await tx.loyaltyBalance.updateMany({
      where: { customerId, program: unit, available: { gte: expired } },
      data: { available: { decrement: expired } },
    });
    if (count === 0) continue;
    await tx.loyaltyWalletEntry.create({
      data: { customerId, program: unit, points: -expired, reason: "AJUSTE", note: EXPIRY_NOTE },
    });
    total += expired;
  }
  return total;
}

// Corrida periódica (lib/birthday-scheduler.ts): clientes con saldo y algún
// movimiento ya vencido. Uno por transacción, con el cliente bloqueado.
export async function expireDuePoints(now = new Date()): Promise<number> {
  const days = await pointsValidDays(prisma);
  if (days === 0) return 0;
  const legacyCutoff = new Date(now.getTime() - days * DAY_MS);
  const candidates = await prisma.loyaltyBalance.findMany({
    where: {
      program: { in: UNITS },
      available: { gt: 0 },
      customer: {
        walletEntries: {
          some: {
            points: { gt: 0 },
            OR: [{ expiresAt: { lte: now } }, { expiresAt: null, createdAt: { lte: legacyCutoff } }],
          },
        },
      },
    },
    select: { customerId: true },
    distinct: ["customerId"],
  });
  let total = 0;
  for (const { customerId } of candidates) {
    total += await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "customers" WHERE "id" = ${customerId} FOR NO KEY UPDATE`;
      return expireCustomerPoints(tx, customerId, now);
    });
  }
  return total;
}

// Próximo vencimiento del saldo de cada negocio: los puntos que quedan son
// los más nuevos; de ellos, cuántos vencen primero y cuándo.
export type NextExpiry = { unit: BusinessUnit; points: number; date: Date } | null;

export async function nextExpiries(db: Db, customerId: string, now = new Date()): Promise<Record<BusinessUnit, NextExpiry>> {
  const days = await pointsValidDays(db);
  const result: Record<BusinessUnit, NextExpiry> = { CAFE: null, PET_SHOP: null };
  if (days === 0) return result;
  const balances = await db.loyaltyBalance.findMany({
    where: { customerId, program: { in: UNITS } },
    select: { program: true, available: true },
  });
  for (const unit of UNITS) {
    let remaining = balances.find((b) => b.program === unit)?.available ?? 0;
    if (remaining <= 0) continue;
    const lots = (await freshLots(db, customerId, unit, now, days))
      .filter((l): l is { points: number; expiresAt: Date } => l.expiresAt !== null)
      .sort((a, b) => b.expiresAt.getTime() - a.expiresAt.getTime());
    // Lo que queda del saldo, de lo más nuevo a lo más viejo.
    const kept: { points: number; date: Date }[] = [];
    for (const lot of lots) {
      if (remaining <= 0) break;
      const take = Math.min(lot.points, remaining);
      remaining -= take;
      kept.push({ points: take, date: lot.expiresAt });
    }
    const oldest = kept.at(-1);
    const last = oldest
      ? {
          date: oldest.date,
          points: kept.filter((k) => k.date.toDateString() === oldest.date.toDateString()).reduce((s, k) => s + k.points, 0),
        }
      : null;
    if (last) result[unit] = { unit, ...last };
  }
  return result;
}
