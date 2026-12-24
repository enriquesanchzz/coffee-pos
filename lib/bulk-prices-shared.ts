// Cambio de precios en lote (Productos → Cambiar precios). Lógica pura: la
// usan la pantalla (vista previa), el servidor (que recalcula, no confía en
// la vista previa) y las pruebas unitarias.

export const BULK_PRICES_HREF = "/productos/precios";
export const MAX_BULK_VARIANTS = 1000;
export const PERCENT_MIN = -90;
export const PERCENT_MAX = 300;
export const AMOUNT_MAX = 100000;

export type PriceRuleMode = "PORCENTAJE" | "MONTO" | "FIJO";
export type PriceRounding = "NINGUNO" | "PESO" | "CINCO" | "NUEVE";
export type PriceRule = { mode: PriceRuleMode; value: number; rounding: PriceRounding };

export const ROUNDING_LABELS: Record<PriceRounding, string> = {
  NINGUNO: "Sin redondeo",
  PESO: "Al peso",
  CINCO: "A múltiplos de $5",
  NUEVE: "Terminación en 9",
};

export class PriceRuleError extends Error {}

export function parsePriceRule(input: { mode?: unknown; value?: unknown; rounding?: unknown }): PriceRule {
  const mode = input.mode;
  if (mode !== "PORCENTAJE" && mode !== "MONTO" && mode !== "FIJO") throw new PriceRuleError("Elige cómo cambiar el precio.");
  const rounding = input.rounding ?? "NINGUNO";
  if (rounding !== "NINGUNO" && rounding !== "PESO" && rounding !== "CINCO" && rounding !== "NUEVE") {
    throw new PriceRuleError("Elige un redondeo válido.");
  }
  const value = typeof input.value === "string" ? Number(input.value.replace(",", ".")) : Number(input.value);
  if (!Number.isFinite(value)) throw new PriceRuleError("Escribe un número.");
  if (mode === "PORCENTAJE") {
    if (value === 0) throw new PriceRuleError("El porcentaje no puede ser 0.");
    if (value < PERCENT_MIN || value > PERCENT_MAX) {
      throw new PriceRuleError(`El porcentaje va de ${PERCENT_MIN}% a +${PERCENT_MAX}%.`);
    }
  } else if (mode === "MONTO") {
    if (value === 0) throw new PriceRuleError("El monto no puede ser $0.");
    if (Math.abs(value) > AMOUNT_MAX) throw new PriceRuleError("El monto es demasiado grande.");
  } else if (!(value > 0) || value > AMOUNT_MAX) {
    throw new PriceRuleError("El precio nuevo debe ser mayor a $0.");
  }
  return { mode, value: Math.round(value * 100) / 100, rounding };
}

// Redondeo del precio resultante. Nunca baja de lo mínimo que tiene sentido
// cobrar en cada modo ($1, $5, $9; sin redondeo, $0.50).
export function roundTo(price: number, rounding: PriceRounding): number {
  const cents = Math.round(price * 100);
  switch (rounding) {
    case "PESO":
      return Math.max(1, Math.round(cents / 100));
    case "CINCO":
      return Math.max(5, Math.round(cents / 500) * 5);
    case "NUEVE": {
      // El x9 más cercano: 152 → 149, 156 → 159, 4 → 9.
      const k = Math.round((cents / 100 + 1) / 10);
      return Math.max(9, k * 10 - 1);
    }
    default:
      return Math.max(0.5, cents / 100);
  }
}

export function applyPriceRule(price: number, rule: PriceRule): number {
  let next: number;
  if (rule.mode === "PORCENTAJE") next = price * (1 + rule.value / 100);
  else if (rule.mode === "MONTO") next = price + rule.value;
  else next = rule.value;
  return roundTo(next, rule.rounding);
}

// "+10% · terminación en 9", "−$15", "Precio fijo $99".
export function describePriceRule(rule: PriceRule): string {
  const money = (n: number) => `$${Number.isInteger(n) ? n : n.toFixed(2)}`;
  const base =
    rule.mode === "PORCENTAJE"
      ? `${rule.value > 0 ? "+" : "−"}${Math.abs(rule.value)}%`
      : rule.mode === "MONTO"
        ? `${rule.value > 0 ? "+" : "−"}${money(Math.abs(rule.value))}`
        : `Precio fijo ${money(rule.value)}`;
  return rule.rounding === "NINGUNO" ? base : `${base} · ${ROUNDING_LABELS[rule.rounding].toLowerCase()}`;
}
