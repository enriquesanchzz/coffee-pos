// Precio promocional de una variante (Productos → variante → Precio
// promocional), sin dependencias del servidor. Vale en la tienda en línea
// (con el normal tachado) y en caja, dentro de sus fechas. Una oferta
// relámpago (lib/flash-offers.ts) gana solo si deja el precio más bajo.

export type PromoFields = {
  price: number;
  promoPrice: number | null;
  promoStartsAt: Date | null;
  promoEndsAt: Date | null;
};

type Decimalish = { toNumber(): number };
type PromoRow = { price: Decimalish; promoPrice: Decimalish | null; promoStartsAt: Date | null; promoEndsAt: Date | null };

// De la fila de Prisma (Decimal) a números.
export function promoFields(v: PromoRow): PromoFields {
  return {
    price: v.price.toNumber(),
    promoPrice: v.promoPrice?.toNumber() ?? null,
    promoStartsAt: v.promoStartsAt,
    promoEndsAt: v.promoEndsAt,
  };
}

export function promoActive(v: PromoFields, now: Date = new Date()): boolean {
  if (v.promoPrice === null || !(v.promoPrice > 0) || v.promoPrice >= v.price) return false;
  if (v.promoStartsAt && v.promoStartsAt > now) return false;
  if (v.promoEndsAt && v.promoEndsAt < now) return false;
  return true;
}

// Lo que se cobra hoy: el promocional si está vigente, si no el normal.
export function currentPrice(v: PromoFields, now: Date = new Date()): number {
  return promoActive(v, now) ? v.promoPrice! : v.price;
}

// "$89.00" → 89. Vacío = sin promoción. Debe ser menor al normal.
export function parsePromoPrice(text: string, regular: number): number | null {
  const value = text.replace(/[$,\s]/g, "");
  if (!value) return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) throw new Error("El precio promocional debe ser mayor a $0.");
  if (Math.round(n * 100) !== n * 100) throw new Error("El precio promocional lleva máximo dos decimales.");
  if (n >= regular) throw new Error("El precio promocional debe ser menor al precio normal.");
  return n;
}
