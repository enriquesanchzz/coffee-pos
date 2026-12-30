// Pago en línea con Clip (lib/online-payments.ts): reglas sin base de datos
// ni red, para el servidor, las pantallas y las pruebas.

// Tiempo para pagar: las piezas quedan apartadas mientras tanto.
export const PAY_WINDOW_MINUTES = 30;
// Si Clip no da una respuesta final, el pedido se libera este tiempo después
// de vencer. El pago se sigue revisando LATE_CHECK_DAYS por si sí entró.
export const RELEASE_AFTER_MINUTES = 120;
export const LATE_CHECK_DAYS = 7;

export type OnlinePaymentState = "PENDIENTE" | "PAGADO" | "VENCIDO" | "REEMBOLSANDO" | "REEMBOLSADO";

export type ClipCheckout = {
  status: string;
  amount: number;
  currency: string;
  receiptNo: string | null;
  reference: string | null;
};

const cents = (n: number) => Math.round(n * 100);

// Qué hacer con lo que contestó Clip. "revisar": dice que se pagó pero no
// coincide con el pedido; no se da por pagado solo.
export function readCheckout(checkout: ClipCheckout, expected: { amount: number; reference: string }): "pagado" | "vencido" | "esperar" | "revisar" {
  if (checkout.status === "CHECKOUT_COMPLETED") {
    return cents(checkout.amount) === cents(expected.amount) &&
      checkout.currency === "MXN" &&
      (checkout.reference === null || checkout.reference === expected.reference)
      ? "pagado"
      : "revisar";
  }
  if (checkout.status === "CHECKOUT_EXPIRED" || checkout.status === "CHECKOUT_CANCELLED") return "vencido";
  return "esperar";
}

// Lo que falta cobrarle al entregar el pedido.
export function amountDue(total: number, payment: { status: OnlinePaymentState; amount: number } | null): number {
  return payment?.status === "PAGADO" ? Math.max(0, cents(total) - cents(payment.amount)) / 100 : total;
}

// Página de pago de Clip: a ningún otro sitio se manda al cliente.
export function isClipCheckoutUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && ["clip.mx", "payclip.com"].some((h) => url.hostname === h || url.hostname.endsWith(`.${h}`));
  } catch {
    return false;
  }
}
