// Redondeo de los precios CALCULADOS del POS (rediseño UX fase 2): leches
// (ModifierOption.priceDelta de "Tipo de leche", que salen de costo ÷ % de
// food cost) y extras sin precio propio. Antes daban +$0.36 o +$2.88 y los
// totales llevaban centavos. El paso se ajusta en Configuración → Costos y
// precios (Branch.priceRoundingStep): $1 o $0.50.

export const PRICE_ROUNDING_STEPS = [1, 0.5] as const;
export const DEFAULT_PRICE_ROUNDING_STEP = 1;

export function isValidRoundingStep(step: number): boolean {
  return (PRICE_ROUNDING_STEPS as readonly number[]).includes(step);
}

// Al paso más cercano (medio hacia arriba), en centavos para no arrastrar
// errores de punto flotante. minOneStep: un extra con costo nunca sale
// gratis (Hielo a $0.02 → $1); una leche casi igual a la base sí puede
// quedar en $0.
export function roundPrice(value: number, step: number = DEFAULT_PRICE_ROUNDING_STEP, minOneStep = false): number {
  if (!(value > 0)) return 0;
  const stepCents = Math.round((isValidRoundingStep(step) ? step : DEFAULT_PRICE_ROUNDING_STEP) * 100);
  const cents = Math.round(value * 100);
  let rounded = Math.round(cents / stepCents) * stepCents;
  if (minOneStep && rounded === 0) rounded = stepCents;
  return rounded / 100;
}
