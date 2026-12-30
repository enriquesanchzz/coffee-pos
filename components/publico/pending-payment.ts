// Pedido que se quedó en la página de pago de Clip: el carrito lo recuerda
// en este navegador hasta que se paga o se cancela (payment-watcher.tsx).
const KEY = "pdp-pago-pendiente";

export function savePendingPayment(token: string) {
  try {
    localStorage.setItem(KEY, token);
  } catch {
    // Sin almacenamiento: solo se pierde el recordatorio.
  }
}

export function readPendingPayment(): string | null {
  try {
    const token = localStorage.getItem(KEY);
    return token && /^[a-z0-9]{10,40}$/.test(token) ? token : null;
  } catch {
    return null;
  }
}

// true si era ese pedido.
export function clearPendingPayment(token: string): boolean {
  if (readPendingPayment() !== token) return false;
  localStorage.removeItem(KEY);
  return true;
}
