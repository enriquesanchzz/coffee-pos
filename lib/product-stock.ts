// Existencias de un producto en su tarjeta de Productos: las piezas de sus
// variantes activas (o los kits que alcanzan), "receta" para lo que se
// prepara y null si no lleva inventario.
export function productStock(product: {
  type: string;
  variants: { isActive: boolean; stock: { onHand: number } | null; kitStock: number | null }[];
}): number | "receta" | null {
  if (product.type === "RECETA") return "receta";
  const pieces = product.variants.filter((v) => v.isActive).flatMap((v) => v.kitStock ?? v.stock?.onHand ?? []);
  return pieces.length > 0 ? pieces.reduce((sum, n) => sum + Math.max(0, n), 0) : null;
}
