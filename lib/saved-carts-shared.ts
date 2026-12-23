// Carritos sin terminar: partes puras (pruebas en tests/unit/carritos.test.ts).

// Se considera abandonado a las 3 h sin pedir, y deja de recordarse a los 7 días.
export const ABANDON_AFTER_HOURS = 3;
export const ABANDON_MAX_DAYS = 7;
// Resultados: pedido en los 7 días siguientes al recordatorio.
export const CART_RESULT_DAYS = 7;
export const CART_PERIOD_DAYS = 90;
export const CART_SEND_FIRST_HOUR = 9;
export const CART_SEND_LAST_HOUR = 20;
export const CART_BATCH = 25;

export type CartLine = { variantId: string; quantity: number };

// Mismos topes que el carrito del navegador (components/publico/store-cart.ts).
export function cleanCartLines(raw: unknown): CartLine[] {
  if (!Array.isArray(raw)) return [];
  const byId = new Map<string, number>();
  for (const item of raw) {
    const id = (item as { variantId?: unknown })?.variantId;
    const qty = Math.floor(Number((item as { quantity?: unknown })?.quantity));
    if (typeof id !== "string" || !/^[A-Za-z0-9_-]{1,40}$/.test(id) || !Number.isFinite(qty) || qty < 1) continue;
    byId.set(id, Math.min(50, (byId.get(id) ?? 0) + qty));
  }
  return [...byId].slice(0, 30).map(([variantId, quantity]) => ({ variantId, quantity }));
}

export function withinCartHours(hour: number) {
  return hour >= CART_SEND_FIRST_HOUR && hour < CART_SEND_LAST_HOUR;
}

export const cartFirstName = (name: string) => name.trim().split(/\s+/)[0] || name.trim();

// "Croquetas 4 kg", "Croquetas 4 kg y Collar", "Croquetas 4 kg y 2 productos más".
export function cartItemsPhrase(labels: string[]) {
  if (labels.length === 0) return "productos";
  if (labels.length === 1) return labels[0];
  if (labels.length === 2) return `${labels[0]} y ${labels[1]}`;
  return `${labels[0]} y ${labels.length - 1} productos más`;
}

// Mismo texto que la plantilla carrito_pendiente (link manual de wa.me).
export function cartReminderMessage(input: { name: string; items: string; siteName: string; url: string }) {
  return `Hola ${cartFirstName(input.name)}, dejaste ${input.items} en tu carrito de ${input.siteName}. Te lo guardamos: termina tu pedido aquí ${input.url}`;
}

export type RemindedCart = { phone: string; remindedAt: Date };
export type PhoneOrder = { id: string; phone: string; at: Date; total: number };

// De los carritos recordados, cuántos pidieron (mismo teléfono) en los días
// siguientes, y cuánto. Cada pedido cuenta una vez.
export function summarizeCartResults(carts: RemindedCart[], orders: PhoneOrder[], windowDays = CART_RESULT_DAYS) {
  const windowMs = windowDays * 24 * 60 * 60 * 1000;
  const counted = new Set<string>();
  let recovered = 0;
  let revenue = 0;
  for (const c of carts) {
    const from = c.remindedAt.getTime();
    const matches = orders.filter((o) => o.phone === c.phone && o.at.getTime() > from && o.at.getTime() <= from + windowMs);
    if (matches.length === 0) continue;
    recovered += 1;
    for (const o of matches) {
      if (counted.has(o.id)) continue;
      counted.add(o.id);
      revenue += o.total;
    }
  }
  const reminded = carts.length;
  return { reminded, recovered, rate: reminded ? Math.round((recovered / reminded) * 100) : 0, revenue: Math.round(revenue * 100) / 100 };
}
