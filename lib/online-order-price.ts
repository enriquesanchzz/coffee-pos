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
};

// Piezas por variante del pedido. Una variante repetida (no debería) se
// queda con el precio más bajo.
export function buildOrderPriceCaps(
  items: { productVariantId: string; unitPrice: number; quantity: number }[]
): Map<string, OrderPriceCap> {
  const caps = new Map<string, OrderPriceCap>();
  for (const item of items) {
    const prev = caps.get(item.productVariantId);
    caps.set(item.productVariantId, {
      price: prev ? Math.min(prev.price, item.unitPrice) : item.unitPrice,
      remaining: (prev?.remaining ?? 0) + item.quantity,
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
  return Math.min(currentPrice, cap.price);
}
