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
// active = false: registro en línea; se activa (y su vigencia empieza) al
// confirmarlo en caja (confirmWebCustomer).
export async function createWelcomeCoupon(tx: Tx, customerId: string, options: { active: boolean }) {
  const branch = await tx.branch.findUnique({
    where: { id: DEFAULT_BRANCH_ID },
    select: { welcomeCouponPercent: true, welcomeCouponValidDays: true, welcomeCouponAmount: true, welcomeCouponMinPurchase: true },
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
  const validDays = branch.welcomeCouponValidDays;
  return tx.discountCode.create({
    data: {
      code: generateWelcomeCouponCode(),
      type: fixed ? "MONTO_FIJO" : "PORCENTAJE",
      value: fixed ? amount : branch.welcomeCouponPercent,
      minPurchase: fixed && branch.welcomeCouponMinPurchase.greaterThan(0) ? branch.welcomeCouponMinPurchase : null,
      customerId,
      isActive: options.active,
      expiresAt: options.active && validDays ? new Date(Date.now() + validDays * 86_400_000) : null,
    },
  });
}
