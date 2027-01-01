// Etiqueta de existencia de un insumo con stock bajo: la misma en
// Inventario y Compras (S6).
export function stockStatusLabel(quantity: number): "Negativo" | "Sin existencias" | "Queda poco" {
  if (quantity < 0) return "Negativo";
  if (quantity === 0) return "Sin existencias";
  return "Queda poco";
}

const number = new Intl.NumberFormat("es-MX");
export function formatQuantity(quantity: number, unit: string) {
  return `${number.format(quantity)} ${unit}`;
}

// Lo mismo, dicho para pedir: "Faltan 101 ml".
export function stockNeedLabel(quantity: number, unit: string) {
  if (quantity < 0) return `Faltan ${formatQuantity(-quantity, unit)}`;
  if (quantity === 0) return "Sin existencias";
  return `Quedan ${formatQuantity(quantity, unit)}`;
}
