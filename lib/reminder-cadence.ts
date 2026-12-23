// Ritmo de recompra de un cliente para un producto (Pet Shop → Resurtido):
// cada cuántos días lo vuelve a comprar. Lógica pura, probada en
// tests/unit/recompra.test.ts.

// Compras a menos de estos días de la anterior cuentan como el mismo
// resurtido (p. ej. una bolsa el lunes y otra el miércoles).
export const SAME_RESTOCK_DAYS = 3;
// Límites del ritmo personal: nunca antes de una semana ni después de
// medio año.
export const CADENCE_MIN_DAYS = 7;
export const CADENCE_MAX_DAYS = 180;

function dayNumber(key: string) {
  return Math.round(Date.parse(`${key}T00:00:00Z`) / 86_400_000);
}

// `dateKeys`: días ("YYYY-MM-DD") en que compró el producto. null si
// todavía no hay al menos dos resurtidos.
export function personalCadence(dateKeys: string[]): { days: number; restocks: number } | null {
  const days = Array.from(new Set(dateKeys)).map(dayNumber).sort((a, b) => a - b);
  const restocks: number[] = [];
  for (const day of days) {
    if (restocks.length === 0 || day - restocks[restocks.length - 1] >= SAME_RESTOCK_DAYS) restocks.push(day);
  }
  if (restocks.length < 2) return null;
  const gaps = restocks.slice(1).map((day, i) => day - restocks[i]).sort((a, b) => a - b);
  const mid = Math.floor(gaps.length / 2);
  const median = gaps.length % 2 ? gaps[mid] : (gaps[mid - 1] + gaps[mid]) / 2;
  return { days: Math.min(CADENCE_MAX_DAYS, Math.max(CADENCE_MIN_DAYS, Math.round(median))), restocks: restocks.length };
}

export type CadenceBasis = "personal" | "producto" | "general";

// Días que tocan para recordarle ese producto:
// - el producto con 0 días no se recuerda nunca;
// - con ritmo personal (si está encendido y ya hay dos resurtidos), el suyo;
// - si no, los días del producto o los generales.
export function resolveReminderDays(input: {
  productDays: number | null;
  generalDays: number;
  personal: { days: number } | null;
  usePersonal: boolean;
}): { days: number; basis: CadenceBasis } | null {
  if (input.productDays === 0) return null;
  if (input.usePersonal && input.personal) return { days: input.personal.days, basis: "personal" };
  const days = input.productDays ?? input.generalDays;
  if (days <= 0) return null;
  return { days, basis: input.productDays !== null ? "producto" : "general" };
}
