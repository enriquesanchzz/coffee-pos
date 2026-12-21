// Prefijo del error de insumos insuficientes que lanzan las acciones del
// POS (ver findShortages en actions/pos.ts). Vive aquí y no en el archivo
// "use server" porque ese solo puede exportar funciones async; el cliente
// lo usa para reconocer el error y ofrecer "vender de todos modos".
export const SHORTAGE_ERROR_PREFIX = "Insumos insuficientes:";

export function isShortageError(message: string) {
  return message.startsWith(SHORTAGE_ERROR_PREFIX);
}

// Pieza de Pet Shop que no alcanza (ver findShortages en actions/pos.ts):
// cuántas quedan y, si hay, cuántas están apartadas por pedidos en línea.
export function describePieceShortage(p: { productName: string; available: number; reserved?: number }) {
  const held = p.reserved ? `; ${p.reserved} apartada${p.reserved === 1 ? "" : "s"} para pedidos en línea` : "";
  return p.available === 0 ? `${p.productName} (ya no hay${held})` : `${p.productName} (quedan ${p.available}${held})`;
}
