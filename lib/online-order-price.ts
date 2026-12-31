// Precio que se respeta al cobrar en caja un pedido de la tienda en línea
// (auditoría 21/12/2026). El cliente vio y aceptó un precio al pedir; si
// en Productos sube el precio antes de que pase a recoger, se le cobra el
// del pedido. Si bajó, se le cobra el nuevo (el más bajo de los dos).
//
// Sin dependencias del servidor: lo usan actions/pos.ts (al cobrar) y
// actions/online-orders.ts (lo que carga el POS), y las pruebas unitarias.

export type OrderPriceCap = {
  // Precio por pieza del pedido.
  price: number;
  // Piezas del pedido a ese precio que aún no se usan en esta venta.
  remaining: number;
  // Pedido con cupón: se cobra exactamente el precio aceptado, aunque el
  // actual haya bajado (el total ya se le dijo, y pudo pagarse en línea).
  exact?: boolean;
};

// Piezas por variante del pedido. Una variante repetida (no debería) se
// queda con el precio más bajo.
export function buildOrderPriceCaps(
  items: { productVariantId: string; unitPrice: number; quantity: number }[],
  exact = false
): Map<string, OrderPriceCap> {
  const caps = new Map<string, OrderPriceCap>();
  for (const item of items) {
    const prev = caps.get(item.productVariantId);
    caps.set(item.productVariantId, {
      price: prev ? Math.min(prev.price, item.unitPrice) : item.unitPrice,
      remaining: (prev?.remaining ?? 0) + item.quantity,
      ...(exact ? { exact } : {}),
    });
  }
  return caps;
}

// Precio de lista que se cobra en una línea: el actual o, si la línea es
// del pedido (sin extras ni modificadores, como se vende la reventa de
// Pet Shop) y le alcanzan piezas del pedido, el menor de los dos. Consume
// las piezas usadas. Una línea con más piezas de las pedidas (el cajero
// agregó) se cobra al precio actual completa.
export function takeOrderPrice(
  caps: Map<string, OrderPriceCap> | null,
  variantId: string,
  quantity: number,
  currentPrice: number,
  plainLine: boolean
): number {
  const cap = caps?.get(variantId);
  if (!cap || !plainLine || quantity > cap.remaining) return currentPrice;
  cap.remaining -= quantity;
  return cap.exact ? cap.price : Math.min(currentPrice, cap.price);
}

// Pedido con cupón: en caja se cobra lo que el cliente aceptó al pedir. Si
// se entrega completo es el descuento del pedido, tal cual; si en caja se
// quitaron piezas, la parte que toca a las que se quedan. Las que se agregan
// en caja no entran.
export type OrderDiscountItem = {
  productVariantId: string;
  unitPrice: number;
  quantity: number;
  // El cupón aplicó a esta línea.
  eligible: boolean;
};

export function acceptedOrderDiscount(
  discountTotal: number,
  items: OrderDiscountItem[],
  sold: { productVariantId: string; quantity: number }[],
  // Cupón de producto gratis: vale por una pieza de esta variante.
  freeVariantId: string | null = null
): number {
  const soldBy = new Map<string, number>();
  for (const line of sold) soldBy.set(line.productVariantId, (soldBy.get(line.productVariantId) ?? 0) + line.quantity);
  if (freeVariantId) return (soldBy.get(freeVariantId) ?? 0) > 0 ? discountTotal : 0;
  const { ordered, kept } = keptCents(items, soldBy);
  if (ordered === 0 || kept === ordered) return discountTotal;
  return Math.round((cents(discountTotal) * kept) / ordered) / 100;
}

const cents = (n: number) => Math.round(n * 100);

// Lo pedido y lo que de eso se cobra, en centavos, de las líneas que cuentan.
function keptCents(items: OrderDiscountItem[], soldBy: Map<string, number>) {
  let ordered = 0;
  let kept = 0;
  for (const item of items) {
    if (!item.eligible) continue;
    ordered += cents(item.unitPrice) * item.quantity;
    kept += cents(item.unitPrice) * Math.min(item.quantity, soldBy.get(item.productVariantId) ?? 0);
  }
  return { ordered, kept };
}

// Pedido con puntos: igual que el cupón, pero en puntos enteros hacia abajo.
// Los que sobran regresan al saldo (lib/online-order-points.ts).
export function acceptedOrderPoints(
  held: { points: number; amount: number },
  items: OrderDiscountItem[],
  sold: { productVariantId: string; quantity: number }[]
): { points: number; amount: number } {
  const soldBy = new Map<string, number>();
  for (const line of sold) soldBy.set(line.productVariantId, (soldBy.get(line.productVariantId) ?? 0) + line.quantity);
  const { ordered, kept } = keptCents(items, soldBy);
  if (held.points <= 0 || ordered === 0 || kept === ordered) return held;
  const points = Math.floor((held.points * kept) / ordered);
  return { points, amount: Math.round((cents(held.amount) * points) / held.points) / 100 };
}

// Total de un pedido en línea: la única suma. El descuento del cupón y los
// puntos nunca tocan el envío.
type Amount = number | { toNumber(): number };
const num = (n: Amount) => (typeof n === "number" ? n : n.toNumber());

export function onlineOrderTotal(order: {
  subtotal: Amount;
  discountTotal: Amount;
  deliveryFee: Amount;
  pointsDiscount?: Amount;
}): number {
  const points = order.pointsDiscount === undefined ? 0 : num(order.pointsDiscount);
  return Math.round((num(order.subtotal) - num(order.discountTotal) - points + num(order.deliveryFee)) * 100) / 100;
}
