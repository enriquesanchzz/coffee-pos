// Etiqueta de existencia de un insumo con stock bajo: la misma en
// Inventario, Compras y el Resumen de Administración (S6).
export function stockStatusLabel(quantity: number): "negativo" | "sin stock" | "stock bajo" {
  if (quantity < 0) return "negativo";
  if (quantity === 0) return "sin stock";
  return "stock bajo";
}
