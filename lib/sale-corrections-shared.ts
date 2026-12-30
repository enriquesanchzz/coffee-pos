// Corregir una venta ya cobrada (Ventas → detalle de venta). Reglas puras:
// las usan la pantalla, el servidor y las pruebas unitarias.
import type { PaymentMethod } from "@prisma/client";

export const CORRECTION_REASON_MAX = 200;
// Formas de pago a las que se puede corregir (el vale se cobra con su código).
export const CORRECTABLE_METHODS = ["EFECTIVO", "TARJETA", "TRANSFERENCIA"] as const satisfies readonly PaymentMethod[];
export type CorrectableMethod = (typeof CORRECTABLE_METHODS)[number];

const METHOD_LABELS: Record<PaymentMethod, string> = {
  EFECTIVO: "Efectivo",
  TARJETA: "Tarjeta",
  TRANSFERENCIA: "Transferencia",
  VALE: "Vale",
};

export function isCorrectableMethod(value: unknown): value is CorrectableMethod {
  return typeof value === "string" && (CORRECTABLE_METHODS as readonly string[]).includes(value);
}

export function cleanCorrectionReason(value: unknown): string {
  const reason = typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
  if (reason.length < 3) throw new Error("Escribe el motivo de la corrección: queda en la bitácora.");
  if (reason.length > CORRECTION_REASON_MAX) throw new Error(`El motivo puede tener hasta ${CORRECTION_REASON_MAX} caracteres.`);
  return reason;
}

export type CorrectionContext = {
  status: "COMPLETADA" | "CANCELADA" | "ABIERTA";
  shiftOpen: boolean;
  returns: number;
  fromOnlineOrder: boolean;
  // La venta usó un cupón o descuento de ese cliente (nivel, cumpleaños…).
  usedCustomerCoupon: boolean;
};

// Por qué no se puede corregir la forma de pago, o null si se puede.
export function paymentCorrectionBlock(ctx: CorrectionContext): string | null {
  if (ctx.status !== "COMPLETADA") return "Solo se corrigen ventas cobradas.";
  if (!ctx.shiftOpen) return "El turno de esta venta ya se cerró: su corte ya se hizo con estas formas de pago.";
  return null;
}

// Por qué no se puede corregir el cliente, o null si se puede.
export function customerCorrectionBlock(ctx: CorrectionContext): string | null {
  if (ctx.status !== "COMPLETADA") return "Solo se corrigen ventas cobradas.";
  if (ctx.returns > 0) return "La venta tiene devoluciones: ya no se puede cambiar el cliente.";
  if (ctx.fromOnlineOrder) return "La venta es de un pedido en línea: el cliente es el que hizo el pedido.";
  if (ctx.usedCustomerCoupon) return "La venta usó un cupón o los puntos del cliente: no se puede pasar a otro.";
  return null;
}

// Un pago en particular: el vale y la transferencia ya confirmada no se tocan.
export function paymentLineBlock(payment: { method: PaymentMethod; verified: boolean }): string | null {
  if (payment.method === "VALE") return "Pagado con vale";
  if (payment.verified) return "Ya confirmado en Conciliación";
  return null;
}

export type PaymentLine = { id: string; method: PaymentMethod; amount: number; verified: boolean };
export type PaymentChange = { paymentId: string; method: CorrectableMethod };

// Valida los cambios contra los pagos de la venta y los describe:
// "Pago de $120.00: Efectivo → Tarjeta".
export function planPaymentChanges(payments: PaymentLine[], changes: PaymentChange[]) {
  const seen = new Set<string>();
  const plan: { payment: PaymentLine; method: CorrectableMethod }[] = [];
  for (const change of changes) {
    if (seen.has(change.paymentId)) throw new Error("Cambio repetido en el mismo pago.");
    seen.add(change.paymentId);
    const payment = payments.find((p) => p.id === change.paymentId);
    if (!payment) throw new Error("Ese pago no es de esta venta; recarga la página.");
    if (!isCorrectableMethod(change.method)) throw new Error("Elige efectivo, tarjeta o transferencia.");
    const block = paymentLineBlock(payment);
    if (block) throw new Error(`Ese pago no se puede corregir: ${block.toLowerCase()}.`);
    if (payment.method !== change.method) plan.push({ payment, method: change.method });
  }
  if (plan.length === 0) throw new Error("No cambiaste ninguna forma de pago.");
  const summary = plan
    .map((c) => `Pago de $${c.payment.amount.toFixed(2)}: ${METHOD_LABELS[c.payment.method]} → ${METHOD_LABELS[c.method]}`)
    .join("; ");
  return { plan, summary };
}
