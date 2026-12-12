import type { StoreProduct, StoreVariant } from "./online-store";

// Presentación de la tienda en línea (rediseño visual de Pata de Perro):
// solo decide cómo se ve, no precios ni existencias.

// Tintes de tarjeta, rotando por posición (clases completas para Tailwind).
const TINTS = ["bg-pdp-tint-1", "bg-pdp-tint-2", "bg-pdp-tint-3", "bg-pdp-tint-4", "bg-pdp-tint-5"] as const;

export function tintClass(index: number): (typeof TINTS)[number] {
  return TINTS[((index % TINTS.length) + TINTS.length) % TINTS.length];
}

export function isSecondHand(category: string): boolean {
  return /segunda\s+mano/i.test(category);
}

// Texto de la etiqueta de la tarjeta.
export function categoryBadge(category: string): string {
  return isSecondHand(category) ? "Segunda mano" : category;
}

// "+" en la tarjeta: solo con una sola presentación y con existencias (con
// tallas u opciones hay que elegir en el detalle).
export function quickAddVariant(product: StoreProduct): StoreVariant | null {
  if (product.variants.length !== 1) return null;
  const [variant] = product.variants;
  return variant.available > 0 ? variant : null;
}

export function piecesLabel(count: number): string {
  return count === 1 ? "1 pieza" : `${count} piezas`;
}

// Total del carrito con los precios conocidos (las variantes que ya no se
// venden en línea no suman).
export function cartTotal(lines: { variantId: string; quantity: number }[], prices: Map<string, number>): number {
  const cents = lines.reduce((sum, l) => {
    const price = prices.get(l.variantId);
    return price === undefined ? sum : sum + Math.round(price * 100) * l.quantity;
  }, 0);
  return cents / 100;
}
