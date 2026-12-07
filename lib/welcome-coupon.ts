import { randomBytes } from "node:crypto";

export const WELCOME_COUPON_PREFIX = "BIENVENIDA-";

// Código legible del cupón de bienvenida (alta en caja y registro en
// línea). 36^6 ≈ 2 mil millones de combinaciones: una colisión contra el
// @unique de DiscountCode.code es prácticamente imposible a esta escala.
export function generateWelcomeCouponCode(): string {
  const alphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const suffix = Array.from(randomBytes(6), (b) => alphabet[b % alphabet.length]).join("");
  return `${WELCOME_COUPON_PREFIX}${suffix}`;
}
