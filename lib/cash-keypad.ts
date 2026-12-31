// Teclado numérico del cobro (y el teclado físico): qué queda en "Recibido"
// al presionar una tecla. `preset` = lo puso "Exacto" o un billete sugerido:
// la siguiente cifra empieza de nuevo en vez de agregarse al final.
export const CASH_KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"] as const;

export function isCashKey(key: string): boolean {
  return /^[0-9.]$/.test(key) || key === "Backspace";
}

export function pressCashKey(value: string, key: string, preset = false): string {
  if (key === "Backspace") return preset ? "" : value.slice(0, -1);
  const current = preset ? "" : value;
  if (key === ".") return current.includes(".") ? current : `${current || "0"}.`;
  if (!/^[0-9]$/.test(key)) return value;
  if (current === "0") return key;
  const [whole, decimals] = current.split(".");
  if (decimals !== undefined ? decimals.length >= 2 : whole.length >= 6) return current;
  return current + key;
}
