// Respuesta de /api/tienda/cupon. null: contestó algo que no es la tienda (por
// ejemplo el túnel sin esa ruta en su lista, docs/cupones-tienda.md). No es
// falta de internet del cliente y no hay que decírselo así.
export const DISCOUNT_UNAVAILABLE =
  "Por ahora no podemos calcular descuentos en línea. Puedes hacer tu pedido sin descuento o escribirnos por WhatsApp.";

export async function readDiscountReply<T extends { ok: boolean }>(res: Response): Promise<T | null> {
  const data = (await res.json().catch(() => null)) as T | null;
  if (data && typeof data.ok === "boolean") return data;
  console.error(`descuentos: la tienda contestó ${res.status} sin datos en /api/tienda/cupon`);
  return null;
}
