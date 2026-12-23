// Apartados (lib/layaways.ts): reglas sin base de datos, para la caja y las pruebas.

// Plazos que ofrece la caja, en días.
export const LAYAWAY_DUE_DAYS = [15, 30, 45, 60] as const;
export const LAYAWAY_DEFAULT_DAYS = 30;
// Primer abono mínimo, en % del total.
export const LAYAWAY_MIN_FIRST_PERCENT = 10;
export const LAYAWAY_METHODS = ["EFECTIVO", "TARJETA", "TRANSFERENCIA"] as const;
export type LayawayMethod = (typeof LAYAWAY_METHODS)[number];

const cents = (n: number) => Math.round(n * 100);

export function minFirstPayment(total: number) {
  return Math.ceil(cents(total) * (LAYAWAY_MIN_FIRST_PERCENT / 100)) / 100;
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
  if (cents(amount) > cents(left)) return `El abono pasa de lo que resta (${formatMx(left)}).`;
  if (first && cents(amount) < cents(minFirstPayment(total))) {
    return `El primer abono es de al menos ${formatMx(minFirstPayment(total))} (${LAYAWAY_MIN_FIRST_PERCENT}%).`;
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

function formatMx(n: number) {
  return `$${n.toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
