import { randomBytes } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { DEFAULT_BRANCH_ID } from "./constants";

export const WELCOME_COUPON_PREFIX = "BIENVENIDA-";

// Código legible del cupón de bienvenida (alta en caja y registro en
// línea). 36^6 ≈ 2 mil millones de combinaciones: una colisión contra el
// @unique de DiscountCode.code es prácticamente imposible a esta escala.
export function generateWelcomeCouponCode(): string {
  const alphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const suffix = Array.from(randomBytes(6), (b) => alphabet[b % alphabet.length]).join("");
  return `${WELCOME_COUPON_PREFIX}${suffix}`;
}

type Tx = Prisma.TransactionClient;

// Cupón de bienvenida de un cliente nuevo, con los ajustes de Configuración
// → Lealtad: en pesos con compra mínima (welcomeCouponAmount > 0) o en %
// (versión anterior). Uno por cliente: si ya tiene uno, no se crea otro.
// Decisión del dueño (30/12/2026): se activa al validar al cliente. El alta
// en caja ya lo valida (nace activo); el registro en línea y el primer pedido
// esperan a que caja confirme su teléfono (activateWelcomeCoupons). La
// vigencia corre desde la activación.
export async function createWelcomeCoupon(tx: Tx, customerId: string, options: { validated: boolean }) {
  const branch = await tx.branch.findUnique({
    where: { id: DEFAULT_BRANCH_ID },
    select: { welcomeCouponPercent: true, welcomeCouponAmount: true, welcomeCouponMinPurchase: true, welcomeCouponValidDays: true },
  });
  if (!branch) return null;
  const amount = branch.welcomeCouponAmount;
  const fixed = amount.greaterThan(0);
  if (!fixed && branch.welcomeCouponPercent <= 0) return null;
  const existing = await tx.discountCode.findFirst({
    where: { customerId, code: { startsWith: WELCOME_COUPON_PREFIX } },
    select: { id: true },
  });
  if (existing) return null;
  return tx.discountCode.create({
    data: {
      code: generateWelcomeCouponCode(),
      type: fixed ? "MONTO_FIJO" : "PORCENTAJE",
      value: fixed ? amount : branch.welcomeCouponPercent,
      minPurchase: fixed && branch.welcomeCouponMinPurchase.greaterThan(0) ? branch.welcomeCouponMinPurchase : null,
      customerId,
      isActive: options.validated,
      awaitsFirstSale: !options.validated,
      expiresAt: options.validated ? welcomeExpiry(branch.welcomeCouponValidDays) : null,
    },
  });
}

export function welcomeExpiry(validDays: number | null, from = new Date()): Date | null {
  return validDays ? new Date(from.getTime() + validDays * 86_400_000) : null;
}

// Caja confirmó el teléfono de quien se registró en línea: su cupón de
// bienvenida pendiente se activa y su vigencia empieza hoy. Regresa los que
// activó (para avisarle por WhatsApp).
export async function activateWelcomeCoupons(tx: Tx, customerId: string): Promise<string[]> {
  const pending = await tx.discountCode.findMany({
    where: { customerId, code: { startsWith: WELCOME_COUPON_PREFIX }, awaitsFirstSale: true, isActive: false, usedAt: null },
    select: { id: true },
  });
  if (pending.length === 0) return [];
  const branch = await tx.branch.findUnique({ where: { id: DEFAULT_BRANCH_ID }, select: { welcomeCouponValidDays: true } });
  const ids = pending.map((c) => c.id);
  await tx.discountCode.updateMany({
    where: { id: { in: ids } },
    data: { isActive: true, awaitsFirstSale: false, activatedBySaleId: null, expiresAt: welcomeExpiry(branch?.welcomeCouponValidDays ?? null) },
  });
  return ids;
}
