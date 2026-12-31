// Dirección de un pedido en línea: la tienda la pide en dos partes ("Calle,
// número y colonia" y "¿Cómo llegamos?") y se guarda junta en el mismo campo
// de siempre, con el mismo tope que el servidor (lib/online-store.ts).
export const ADDRESS_MAX = 300;
const HINT = ". Cómo llegar: ";

export function joinAddress(street: string, hint: string) {
  const a = street.trim();
  const b = hint.trim();
  return a && b ? `${a.replace(/\.+$/, "")}${HINT}${b}` : a;
}

// La dirección guardada de un cliente, de regreso en sus dos partes.
export function splitAddress(saved: string | null | undefined): { street: string; hint: string } {
  const text = saved?.trim() ?? "";
  const at = text.indexOf(HINT);
  return at < 0 ? { street: text, hint: "" } : { street: text.slice(0, at), hint: text.slice(at + HINT.length) };
}

// Cuánto cabe en una parte según lo que ya ocupa la otra.
export function addressRoom(other: string) {
  const used = other.trim().length;
  return Math.max(0, ADDRESS_MAX - (used ? used + HINT.length : 0));
}
