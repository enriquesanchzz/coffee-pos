// Mayoreo: reglas puras, para el cobro (actions/pos.ts), las pantallas y
// las pruebas.
//
// Cada variante puede tener un precio de mayoreo (por pieza) y, opcional,
// una cantidad mínima:
//   - Un cliente mayorista (Customer.isWholesale) siempre paga el precio
//     de mayoreo, lleve las piezas que lleve.
//   - Cualquier otro cliente lo paga si lleva la cantidad mínima o más en
//     esa línea. Sin cantidad mínima, el precio es solo para mayoristas.
// Solo aplica si es más barato que el precio normal. No se junta con
// otras promociones ni con descuentos de la venta (igual que un 2x1).

export const WHOLESALE_PROMOTION_NAME = "Precio de mayoreo";

export function wholesaleUnitPrice(input: {
  listPrice: number;
  wholesalePrice: number | null;
  minQty: number | null;
  quantity: number;
  isWholesaleCustomer: boolean;
}): number | null {
  const { listPrice, wholesalePrice, minQty, quantity, isWholesaleCustomer } = input;
  if (wholesalePrice === null || !(wholesalePrice > 0) || wholesalePrice >= listPrice) return null;
  if (isWholesaleCustomer) return wholesalePrice;
  if (minQty !== null && minQty > 0 && quantity >= minQty) return wholesalePrice;
  return null;
}

export type WholesaleInput = { wholesalePrice: string | number | null | undefined; wholesaleMinQty: string | number | null | undefined };

// Valida lo que se captura en el producto. Regresa null en ambos para
// quitar el mayoreo.
export function parseWholesale(input: WholesaleInput, listPrice: number): { wholesalePrice: number | null; wholesaleMinQty: number | null } {
  const rawPrice = input.wholesalePrice === undefined || input.wholesalePrice === null ? "" : String(input.wholesalePrice).trim();
  const rawQty = input.wholesaleMinQty === undefined || input.wholesaleMinQty === null ? "" : String(input.wholesaleMinQty).trim();
  if (rawPrice === "") {
    if (rawQty !== "") throw new Error("Pon el precio de mayoreo, o deja vacía la cantidad mínima.");
    return { wholesalePrice: null, wholesaleMinQty: null };
  }
  const price = Number(rawPrice);
  if (!Number.isFinite(price) || price <= 0) throw new Error("El precio de mayoreo debe ser mayor a cero.");
  if (Math.round(price * 100) !== price * 100 && Math.abs(Math.round(price * 100) - price * 100) > 1e-6) {
    throw new Error("El precio de mayoreo solo puede tener centavos (dos decimales).");
  }
  if (price >= listPrice) throw new Error("El precio de mayoreo debe ser menor al precio normal.");
  let minQty: number | null = null;
  if (rawQty !== "") {
    minQty = Number(rawQty);
    if (!Number.isInteger(minQty) || minQty < 2 || minQty > 999) throw new Error("La cantidad mínima de mayoreo debe ser un número entero de 2 a 999.");
  }
  return { wholesalePrice: Math.round(price * 100) / 100, wholesaleMinQty: minQty };
}

export function wholesaleLabel(price: number | null, minQty: number | null, format: (n: number) => string) {
  if (price === null) return null;
  return minQty ? `Mayoreo ${format(price)} desde ${minQty} pzas` : `Mayoreo ${format(price)} (solo mayoristas)`;
}
