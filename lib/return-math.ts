// Cuánto se reembolsa en una devolución (actions/pos.ts createSaleReturn y la
// vista previa del diálogo). Puro y en centavos para que servidor y pantalla
// den exactamente el mismo número.
//
// Cada pieza regresa su parte de lo cobrado: su importe de línea con el
// descuento de la venta repartido en proporción (total / subtotal). La
// propina no se reembolsa. Cuando la devolución completa la venta, se
// reembolsa exactamente lo que faltaba (sin centavos sueltos por redondeo).

export type ReturnableItem = {
  id: string;
  quantity: number;
  lineTotal: number;
  returnedBefore: number;
  // false: el envío y lo que no se puede devolver (no cuenta para "completa").
  returnable: boolean;
  // El envío de una venta con cupón: el descuento no lo tocó, así que las
  // piezas cargan con todo el descuento.
  undiscounted?: boolean;
};

export type ReturnRequestLine = { saleItemId: string; quantity: number };

export type ReturnRefund = {
  lines: { saleItemId: string; quantity: number; amount: number }[];
  total: number;
  // Con esta devolución ya no queda nada por devolver de la venta.
  completesSale: boolean;
};

const cents = (n: number) => Math.round(n * 100);

export function computeReturnRefund(input: {
  saleTotal: number;
  saleSubtotal: number;
  alreadyRefunded: number;
  items: ReturnableItem[];
  request: ReturnRequestLine[];
}): ReturnRefund {
  const byId = new Map(input.items.map((item) => [item.id, item]));
  const seen = new Set<string>();
  const totalCents = cents(input.saleTotal);
  const subtotalCents = cents(input.saleSubtotal);
  const remainingCents = Math.max(0, totalCents - cents(input.alreadyRefunded));

  const fullCents = input.items.reduce((sum, item) => sum + (item.undiscounted ? cents(item.lineTotal) : 0), 0);

  const lines: { saleItemId: string; quantity: number; amountCents: number }[] = [];
  for (const line of input.request) {
    if (line.quantity === 0) continue;
    const item = byId.get(line.saleItemId);
    if (!item) throw new Error("Ese producto no es de esta venta.");
    if (!item.returnable) throw new Error("Ese renglón no se puede devolver.");
    if (seen.has(item.id)) throw new Error("Un producto viene dos veces en la devolución.");
    seen.add(item.id);
    if (!Number.isInteger(line.quantity) || line.quantity < 0) throw new Error("La cantidad a devolver no es válida.");
    const available = item.quantity - item.returnedBefore;
    if (line.quantity > available) {
      throw new Error(
        available <= 0
          ? "Ese producto ya se devolvió completo."
          : `Solo quedan ${available} ${available === 1 ? "pieza" : "piezas"} por devolver de ese producto.`
      );
    }
    const share = subtotalCents > fullCents ? Math.max(0, totalCents - fullCents) / (subtotalCents - fullCents) : 0;
    const amountCents = Math.round(((cents(item.lineTotal) * line.quantity) / item.quantity) * share);
    lines.push({ saleItemId: item.id, quantity: line.quantity, amountCents });
  }
  if (lines.length === 0) throw new Error("Elige al menos una pieza para devolver.");

  const requested = new Map(lines.map((l) => [l.saleItemId, l.quantity]));
  const completesSale = input.items.every((item) =>
    item.returnable
      ? item.returnedBefore + (requested.get(item.id) ?? 0) >= item.quantity
      : cents(item.lineTotal) === 0
  );

  let sum = lines.reduce((acc, l) => acc + l.amountCents, 0);
  const target = completesSale ? remainingCents : Math.min(sum, remainingCents);
  // El ajuste (redondeo o tope) va en el último renglón, nunca por debajo de 0.
  let diff = target - sum;
  for (let i = lines.length - 1; i >= 0 && diff !== 0; i--) {
    const next = Math.max(0, lines[i].amountCents + diff);
    diff -= next - lines[i].amountCents;
    lines[i].amountCents = next;
  }
  sum = lines.reduce((acc, l) => acc + l.amountCents, 0);

  return {
    lines: lines.map((l) => ({ saleItemId: l.saleItemId, quantity: l.quantity, amount: l.amountCents / 100 })),
    total: sum / 100,
    completesSale,
  };
}

// Reportes: una venta vista sin lo devuelto (las devoluciones restan en la
// fecha de la venta original). Cada renglón queda con las piezas que no se
// devolvieron y su importe en proporción; el total, sin lo reembolsado.
export function netOfReturns<T extends { id: string; quantity: number; lineTotal: number }>(
  sale: { total: number; items: T[] },
  returns: { refundAmount: number; items: { saleItemId: string; quantity: number }[] }[]
): { total: number; refunded: number; fullyReturned: boolean; items: (T & { netQuantity: number; netLineTotal: number })[] } {
  const returnedByItem = new Map<string, number>();
  let refunded = 0;
  for (const r of returns) {
    refunded += r.refundAmount;
    for (const ri of r.items) returnedByItem.set(ri.saleItemId, (returnedByItem.get(ri.saleItemId) ?? 0) + ri.quantity);
  }
  const items = sale.items.map((item) => {
    const netQuantity = Math.max(0, item.quantity - (returnedByItem.get(item.id) ?? 0));
    const netLineTotal = item.quantity > 0 ? Math.round((item.lineTotal * netQuantity * 100) / item.quantity) / 100 : 0;
    return { ...item, netQuantity, netLineTotal };
  });
  const total = Math.round((sale.total - refunded) * 100) / 100;
  return {
    total,
    refunded,
    fullyReturned: returns.length > 0 && items.every((i) => i.netQuantity === 0 || i.netLineTotal === 0) && total <= 0,
    items,
  };
}
