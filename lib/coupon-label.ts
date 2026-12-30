import type { BusinessUnit, DiscountType, VariantTemperature } from "@prisma/client";
import { BUSINESS_UNIT_LABELS } from "./business-unit";

const TEMPERATURE_LABELS: Record<VariantTemperature, string> = {
  CALIENTE: "Caliente",
  FRIO: "Frío",
  FRAPPE: "Frappé",
};

// "Chico, Caliente": dos variantes de un producto pueden llamarse igual y
// distinguirse solo por la temperatura.
export function variantLabel(variant: { name: string; temperature: VariantTemperature | null }): string {
  return variant.temperature ? `${variant.name}, ${TEMPERATURE_LABELS[variant.temperature]}` : variant.name;
}

// Texto de un cupón para el cajero y el cliente, ej. "10% en Cafetería",
// "Latte (Chico, Frío) gratis", "5% en Pet Shop (permanente)". Lo comparten
// el POS, Códigos de descuento, el perfil del cliente y /lealtad.
export type CouponForLabel = {
  type: DiscountType;
  value: { toNumber(): number } | number;
  businessUnit: BusinessUnit | null;
  isReusable: boolean;
  productVariant: { name: string; temperature: VariantTemperature | null; product: { name: string } } | null;
  // Cupón de cumpleaños (lib/birthdays.ts): del cliente, o de su mascota.
  birthdayGrant?: { pet: { name: string } | null } | null;
  // Compra mínima y tope en pesos (bienvenida, cumpleaños).
  minPurchase?: { toNumber(): number } | number | null;
  maxDiscount?: { toNumber(): number } | number | null;
};

function num(value: { toNumber(): number } | number): number {
  return typeof value === "number" ? value : value.toNumber();
}

// "$20", "$12.50", "$1,200".
function money(value: number): string {
  return `$${value.toLocaleString("es-MX", { minimumFractionDigits: Number.isInteger(value) ? 0 : 2, maximumFractionDigits: 2 })}`;
}

export const COUPON_LABEL_INCLUDE = {
  productVariant: { select: { name: true, temperature: true, product: { select: { name: true } } } },
  birthdayGrant: { select: { pet: { select: { name: true } } } },
} as const;

export function couponLabel(code: CouponForLabel): string {
  if (code.productVariant) return `${code.productVariant.product.name} (${variantLabel(code.productVariant)}) gratis`;
  const value = num(code.value);
  const amount =
    code.type === "PORCENTAJE" ? `${value}%` : code.type === "MONTO_FIJO" ? `$${value.toFixed(2)}` : `precio final $${value.toFixed(2)}`;
  const scope = code.businessUnit ? ` en ${BUSINESS_UNIT_LABELS[code.businessUnit]}` : "";
  const cap = code.maxDiscount != null && code.type === "PORCENTAJE" ? ` (máx. ${money(num(code.maxDiscount))})` : "";
  const min = code.minPurchase != null && num(code.minPurchase) > 0 ? ` · compra mínima ${money(num(code.minPurchase))}` : "";
  const birthday = code.birthdayGrant ? ` · cumpleaños${code.birthdayGrant.pet ? ` de ${code.birthdayGrant.pet.name}` : ""}` : "";
  return `${amount}${scope}${cap}${code.isReusable ? " (permanente)" : ""}${min}${birthday}`;
}
