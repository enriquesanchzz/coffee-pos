// Apartados (lib/layaways.ts): reglas sin base de datos, para la caja y las pruebas.

// Anticipo (primer abono) mínimo, en % del total.
export const LAYAWAY_MIN_FIRST_PERCENT = 10;
export const LAYAWAY_METHODS = ["EFECTIVO", "TARJETA", "TRANSFERENCIA"] as const;
export type LayawayMethod = (typeof LAYAWAY_METHODS)[number];

const cents = (n: number) => Math.round(n * 100);

export function minFirstPayment(total: number) {
  return Math.ceil(cents(total) * (LAYAWAY_MIN_FIRST_PERCENT / 100)) / 100;
}

// Botones de 10%, 20% y 50%: el primero es el mínimo exacto, con centavos.
export const LAYAWAY_FIRST_PERCENTS = [LAYAWAY_MIN_FIRST_PERCENT, 20, 50] as const;
export function firstPaymentFor(total: number, percent: number) {
  if (percent === LAYAWAY_MIN_FIRST_PERCENT) return minFirstPayment(total);
  return Math.round((cents(total) * percent) / 100) / 100;
}

// Lo que se puede apartar de una cuenta: piezas de Pet Shop. Lo demás
// (cafetería, envío) se queda en ella. El servidor revisa que lleven inventario.
export function isLayawayLine(line: {
  businessUnit?: string | null;
  maxQuantity?: number | null;
  modifiers: unknown[];
  extraIngredients: unknown[];
}) {
  return line.businessUnit === "PET_SHOP" && line.maxQuantity != null && line.modifiers.length === 0 && line.extraIngredients.length === 0;
}

export function remainingBalance(total: number, paid: number) {
  return Math.max(0, cents(total) - cents(paid)) / 100;
}

// Error en palabras, o null si el abono se puede recibir.
export function abonoError(input: { amount: number; total: number; paid: number; first: boolean }): string | null {
  const { amount, total, paid, first } = input;
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) return "El abono debe ser mayor a cero.";
  if (Math.abs(amount * 100 - cents(amount)) > 1e-6) {
    return "El abono va en pesos y centavos.";
  }
  const left = remainingBalance(total, paid);
  if (first && cents(amount) >= cents(left)) return "Cubre el total: mejor cóbralo.";
  if (cents(amount) > cents(left)) return `El abono pasa de lo que resta (${formatMx(left)}).`;
  if (first && cents(amount) < cents(minFirstPayment(total))) {
    return `El anticipo mínimo es ${formatMx(minFirstPayment(total))}.`;
  }
  return null;
}

export function dueDateFrom(start: Date, days: number) {
  return new Date(start.getTime() + days * 24 * 60 * 60 * 1000);
}

// Días que faltan para el vencimiento (negativo: ya venció).
export function daysLeft(dueAt: Date, now: Date = new Date()) {
  return Math.ceil((dueAt.getTime() - now.getTime()) / (24 * 60 * 60 * 1000));
}

// "Venció hace 2 días", "Vence en 3 días"; null si falta más (va la fecha).
export function dueText(days: number): string | null {
  if (days < 0) return `Venció hace ${-days} ${days === -1 ? "día" : "días"}`;
  if (days > 3) return null;
  return days < 1 ? "Vence hoy" : `Vence en ${days} ${days === 1 ? "día" : "días"}`;
}

function formatMx(n: number) {
  return `$${n.toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
