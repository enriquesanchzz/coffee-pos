// Medidas de etiqueta para impresora térmica de rollo (una etiqueta por
// página). Compartido por Productos (selector) y la página de etiquetas.
export const LABEL_SIZES = [
  { value: "50x25", label: "50 × 25 mm", width: 50, height: 25 },
  { value: "40x30", label: "40 × 30 mm", width: 40, height: 30 },
  { value: "58x40", label: "58 × 40 mm", width: 58, height: 40 },
  { value: "62x29", label: "62 × 29 mm", width: 62, height: 29 },
] as const;

export function labelSize(value: string | undefined | null) {
  return LABEL_SIZES.find((s) => s.value === value) ?? LABEL_SIZES[0];
}

export function labelsHref(items: { variantId: string; count: number }[], size: string) {
  const list = items.map((i) => `${i.variantId}:${i.count}`).join(",");
  return `/productos/etiquetas?items=${encodeURIComponent(list)}&size=${encodeURIComponent(size)}`;
}
