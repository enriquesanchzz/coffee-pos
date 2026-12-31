import type { BusinessUnit } from "@prisma/client";
import { netByUnit, type UnitLine } from "./business-unit";

// Propina solo sobre cafetería (decisión del dueño, dic 2026). Sin imports
// de servidor: lo usan el cobro, la pre-cuenta y actions/pos.ts.
//
// Base = lo que se cobra de cafetería después de descuentos. El envío nunca
// cuenta. Los porcentajes se redondean a pesos enteros.

export type TipLine = UnitLine & { isDelivery?: boolean };

// A qué se le cargó el descuento de la cuenta: el alcance del cupón, o lo
// que se pagó con puntos en cada negocio.
export type TipDiscount = {
  amount: number;
  scope?: { businessUnit: BusinessUnit | null; productVariantId: string | null } | null;
  points?: Partial<Record<BusinessUnit, number>> | null;
};

const toCents = (n: number) => Math.round(n * 100);

export const TIP_NEEDS_CAFE = "La propina solo aplica a cafetería.";

export function hasCafeLines(lines: { unit: BusinessUnit; isDelivery?: boolean }[]): boolean {
  return lines.some((l) => l.unit === "CAFE" && !l.isDelivery);
}

export function cafeTipBase(lines: TipLine[], discount: TipDiscount = { amount: 0 }): number {
  if (!hasCafeLines(lines)) return 0;
  // El envío se cuenta aparte de cafetería, y ningún cupón lo descuenta.
  const units = lines.map((l) =>
    l.isDelivery ? { ...l, unit: "PET_SHOP" as const, discountable: l.discountable && !discount.scope } : l
  );
  const cents = (list: TipLine[]) => list.reduce((sum, l) => sum + toCents(l.amount), 0);
  if (discount.points) {
    const cafe = cents(units.filter((l) => l.unit === "CAFE"));
    return Math.max(0, cafe - toCents(discount.points.CAFE ?? 0)) / 100;
  }
  const paid = Math.max(0, cents(units) - toCents(discount.amount)) / 100;
  return Math.max(0, netByUnit(units, paid, discount.scope ?? null).CAFE);
}

// $27 de café al 10% → $3.
export function tipForPercent(base: number, percent: number): number {
  return Math.round((toCents(base) * percent) / 10_000);
}

// Pago dividido: la cafetería que le toca a quien paga `part` de `due`.
export function cafeShare(base: number, part: number, due: number): number {
  if (due <= 0 || part <= 0) return 0;
  return Math.round((toCents(base) * Math.min(toCents(part), toCents(due))) / toCents(due)) / 100;
}

export function isHighTip(tip: number, base: number, thresholdPercent: number): boolean {
  return tip > 0 && tip > (base * thresholdPercent) / 100;
}
