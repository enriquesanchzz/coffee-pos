import type { BusinessUnit } from "@prisma/client";

// Saldo canjeable de lealtad (pedido del dueño, dic 2026). Sin imports de
// servidor: lo usan el cobro (actions/pos.ts), la pantalla de Caja y las
// pruebas.
//
// - Cada punto vale `pointValue` pesos (1 por omisión).
// - Por negocio: compra mínima para canjear, % máximo de la compra y tope en
//   pesos por venta. La base es lo que ese negocio cobra en la cuenta, sin
//   líneas con promoción automática ni productos excluidos del programa.
// - Se canjea lo más que permitan los topes; el resto del saldo se
//   conserva. Siempre puntos enteros y hacia abajo.

export type RedeemRule = {
  enabled: boolean;
  minPurchase: number;
  maxPercent: number;
  maxAmount: number;
};

export type RedeemConfig = {
  pointValue: number;
  rules: Record<BusinessUnit, RedeemRule>;
};

export const DEFAULT_REDEEM_RULE: RedeemRule = { enabled: true, minPurchase: 200, maxPercent: 5, maxAmount: 100 };

export const REDEEM_LIMITS = {
  pointValue: { min: 0.01, max: 1_000 },
  minPurchase: { min: 0, max: 100_000 },
  maxPercent: { min: 0, max: 100 },
  maxAmount: { min: 0, max: 100_000 },
} as const;

const UNITS: BusinessUnit[] = ["CAFE", "PET_SHOP"];

// Valor de la opción "Usar mis puntos" en el carrito de la tienda (no es un
// cupón: ningún código lleva "*").
export const STORE_POINTS_CODE = "*PUNTOS";

const toCents = (n: number) => Math.round(n * 100);

// % de puntos que da un producto: el suyo, si no el de su categoría, si no
// 100. 0 = excluido (no da puntos ni se paga con puntos).
export function effectiveEarnPercent(productPercent: number | null | undefined, categoryPercent: number | null | undefined) {
  const value = productPercent ?? categoryPercent ?? 100;
  return Math.min(100, Math.max(0, Math.round(value)));
}

export type RedeemLine = {
  unit: BusinessUnit;
  amount: number; // lo que cobra la línea (precio × cantidad, ya con promoción)
  discountable: boolean; // false = ya trae una promoción automática
  earnPercent: number; // effectiveEarnPercent
};

export type RedeemQuote = {
  unit: BusinessUnit;
  base: number; // sobre qué monto se calculan los topes
  available: number; // puntos del cliente en ese negocio
  maxAmount: number; // tope en pesos para esta cuenta
  points: number; // puntos que se usarían
  amount: number; // descuento en pesos
  reason: string | null; // por qué no se puede canjear (o menos)
};

// Base para canjear de un negocio: líneas sin promoción y que sí entran al
// programa.
export function redeemBase(lines: RedeemLine[], unit: BusinessUnit): number {
  const cents = lines
    .filter((l) => l.unit === unit && l.discountable && l.earnPercent > 0)
    .reduce((sum, l) => sum + toCents(l.amount), 0);
  return cents / 100;
}

export function quoteRedemption(
  lines: RedeemLine[],
  available: Record<BusinessUnit, number>,
  config: RedeemConfig
): RedeemQuote[] {
  const valueCents = toCents(config.pointValue);
  return UNITS.flatMap((unit) => {
    const base = redeemBase(lines, unit);
    if (base <= 0) return [];
    const rule = config.rules[unit];
    const points = Math.max(0, Math.floor(available[unit] ?? 0));
    const quote = (reason: string | null, maxCents = 0, use = 0): RedeemQuote => ({
      unit,
      base,
      available: points,
      maxAmount: maxCents / 100,
      points: use,
      amount: (use * valueCents) / 100,
      reason,
    });
    if (!rule.enabled) return [quote("Este negocio no acepta puntos.")];
    if (points <= 0) return [quote("No tiene puntos.")];
    if (toCents(base) < toCents(rule.minPurchase)) {
      return [quote(`Se pueden usar puntos en compras desde $${rule.minPurchase.toLocaleString("es-MX")}.`)];
    }
    const byPercent = Math.floor((toCents(base) * rule.maxPercent) / 100);
    const maxCents = Math.min(byPercent, toCents(rule.maxAmount));
    const use = valueCents > 0 ? Math.min(points, Math.floor(maxCents / valueCents)) : 0;
    if (use <= 0) return [quote("El tope de esta compra no alcanza para un punto.", maxCents)];
    return [quote(null, maxCents, use)];
  });
}

export function redemptionTotal(quotes: RedeemQuote[]) {
  const cents = quotes.reduce((sum, q) => sum + toCents(q.amount), 0);
  return { points: quotes.reduce((sum, q) => sum + q.points, 0), amount: cents / 100 };
}

// Lo que de verdad genera puntos en cada negocio. `unitNet` es lo cobrado
// de ese negocio después del cupón (lib/business-unit.ts netByUnit) pero
// antes de los puntos; los puntos usados se restan de las líneas que entran
// al programa. Cada línea cuenta según su %: excluidas 0, bajo margen menos.
export type EarnLine = { unit: BusinessUnit; amount: number; earnPercent: number };

export function earnableByUnit(
  lines: EarnLine[],
  unitNet: Record<BusinessUnit, number>,
  pointsDiscount: Record<BusinessUnit, number>
): Record<BusinessUnit, number> {
  const result: Record<BusinessUnit, number> = { CAFE: 0, PET_SHOP: 0 };
  for (const unit of UNITS) {
    const unitLines = lines.filter((l) => l.unit === unit);
    const grossCents = unitLines.reduce((sum, l) => sum + toCents(l.amount), 0);
    const netCents = Math.max(0, toCents(unitNet[unit] ?? 0));
    if (grossCents <= 0 || netCents <= 0) continue;
    // Cada línea después del cupón, en proporción.
    const nets = unitLines.map((l) => (toCents(l.amount) * netCents) / grossCents);
    const eligibleCents = unitLines.reduce((sum, l, i) => sum + (l.earnPercent > 0 ? nets[i] : 0), 0);
    const pointsCents = Math.min(toCents(pointsDiscount[unit] ?? 0), eligibleCents);
    let earnCents = 0;
    unitLines.forEach((l, i) => {
      if (l.earnPercent <= 0) return;
      const share = eligibleCents > 0 ? (nets[i] * pointsCents) / eligibleCents : 0;
      earnCents += ((nets[i] - share) * l.earnPercent) / 100;
    });
    result[unit] = Math.floor(earnCents) / 100;
  }
  return result;
}

// Revisa lo que manda el formulario de Lealtad; regresa el error o null.
export function redeemRuleProblem(rule: RedeemRule, label: string): string | null {
  const checks: [number, { min: number; max: number }, string][] = [
    [rule.minPurchase, REDEEM_LIMITS.minPurchase, "la compra mínima"],
    [rule.maxPercent, REDEEM_LIMITS.maxPercent, "el porcentaje máximo"],
    [rule.maxAmount, REDEEM_LIMITS.maxAmount, "el tope por compra"],
  ];
  for (const [value, { min, max }, name] of checks) {
    if (!Number.isFinite(value) || value < min || value > max) return `${label}: ${name} debe estar entre ${min} y ${max.toLocaleString("es-MX")}.`;
  }
  if (!Number.isInteger(rule.maxPercent)) return `${label}: el porcentaje máximo debe ser entero.`;
  return null;
}
