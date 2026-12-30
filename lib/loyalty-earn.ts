import type { BusinessUnit, LoyaltyEarnMethod, LoyaltyProgram } from "@prisma/client";

// Cómo gana puntos cada negocio (Configuración → Lealtad), sobre lo cobrado
// del ticket (después de descuentos, sin propina):
//   POR_MONTO   value = X  → 1 punto por cada $X completos.
//   PORCENTAJE  value = P  → el P% de lo cobrado, en puntos (1 punto = $1).
// Siempre hacia abajo y en centavos, para que 0.1 + 0.2 no pierda un punto.
export type EarnRule = { method: LoyaltyEarnMethod; value: number };

export const EARN_LIMITS = {
  POR_MONTO: { min: 1, max: 100_000 },
  PORCENTAJE: { min: 0, max: 100 },
} as const;

export function pointsFor(amount: number, rule: EarnRule): number {
  const cents = Math.round(amount * 100);
  const value = Math.round(rule.value * 100);
  if (cents <= 0 || value <= 0) return 0;
  if (rule.method === "POR_MONTO") return Math.floor(cents / value);
  return Math.floor((cents * value) / 1_000_000);
}

export function pointsForSplit(
  split: Record<BusinessUnit, number>,
  rules: Record<BusinessUnit, EarnRule>
): Record<LoyaltyProgram, number> {
  const cafe = pointsFor(split.CAFE, rules.CAFE);
  const pet = pointsFor(split.PET_SHOP, rules.PET_SHOP);
  return { CAFE: cafe, PET_SHOP: pet, GLOBAL: cafe + pet };
}

function amountText(v: number) {
  return Number.isInteger(v) ? String(v) : v.toFixed(2);
}

// Texto corto de la regla ("1 punto por cada $20", "5% en puntos").
export function earnRuleLabel(rule: EarnRule): string {
  return rule.method === "POR_MONTO" ? `1 punto por cada $${amountText(rule.value)}` : `${amountText(rule.value)}% en puntos`;
}

// La misma regla dicha al cliente (página de registro). null = no da puntos.
export function earnRuleSentence(rule: EarnRule): string | null {
  if (rule.value <= 0) return null;
  return rule.method === "PORCENTAJE"
    ? `El ${amountText(rule.value)}% de cada compra se vuelve puntos.`
    : `${earnRuleLabel(rule)}.`;
}

// Revisa lo que manda el formulario; regresa el mensaje de error o null.
export function earnRuleProblem(rule: { method: string; value: number }, label: string): string | null {
  if (rule.method !== "POR_MONTO" && rule.method !== "PORCENTAJE") return `${label}: elige cómo se ganan los puntos.`;
  const { min, max } = EARN_LIMITS[rule.method];
  if (!Number.isFinite(rule.value) || rule.value < min || rule.value > max) {
    return rule.method === "POR_MONTO"
      ? `${label}: la cantidad por punto debe estar entre $${min} y $${max.toLocaleString("es-MX")}.`
      : `${label}: el porcentaje debe estar entre ${min}% y ${max}%.`;
  }
  if (Math.abs(rule.value * 100 - Math.round(rule.value * 100)) > 1e-6) return `${label}: máximo dos decimales.`;
  return null;
}
