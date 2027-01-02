// Calidad del catálogo (lib/catalog-quality.ts): reglas sin base de datos,
// para el servidor y las pruebas.

export const CATALOG_QUALITY_HREF = "/productos/calidad";
// Margen mínimo sano sobre el precio sin IVA.
export const MIN_MARGIN_PERCENT = 20;
// Aviso de caducidad cuando el insumo no tiene sus propios días de alerta.
export const DEFAULT_EXPIRY_ALERT_DAYS = 30;

export const QUALITY_KINDS = [
  "margen-negativo",
  "caducado",
  "agotado-visible",
  "margen-bajo",
  "por-caducar",
  "sin-foto",
  "sin-descripcion",
  "sin-costo",
] as const;
export type QualityKind = (typeof QUALITY_KINDS)[number];

export const QUALITY_LABELS: Record<QualityKind, { title: string; hint: string }> = {
  "margen-negativo": { title: "Margen negativo", hint: "Se vende por debajo de lo que cuesta." },
  caducado: { title: "Caducados en existencia", hint: "Piezas con fecha de caducidad vencida: retíralas o dalas de baja como merma." },
  "agotado-visible": {
    title: "Agotados pero visibles en la tienda",
    hint: "Se ven en la tienda sin existencia: reabastece o quítalos de la tienda.",
  },
  "margen-bajo": { title: `Margen menor a ${MIN_MARGIN_PERCENT}%`, hint: "Revisa el precio o el costo con el proveedor." },
  "por-caducar": { title: "Por caducar", hint: "Promuévelos o ponlos en oferta antes de que venzan." },
  "sin-foto": { title: "Sin foto", hint: "En la tienda en línea, un producto sin foto casi no se vende." },
  "sin-descripcion": { title: "Sin descripción", hint: "Agrega para qué sirve, materiales o medidas en la ficha de la tienda." },
  "sin-costo": {
    title: "Sin costo registrado",
    hint: "Sin costo no se puede calcular el margen ni la utilidad. Captúralo en el producto, en Compras o en la receta.",
  },
};

export type QualityIssue = {
  kind: QualityKind;
  productId: string;
  productName: string;
  variantId?: string;
  variantName?: string;
  // Texto corto con el dato ("Precio $90 · costo $95 · margen -5.6%").
  detail: string;
};

// Margen sobre el precio sin IVA (con IVA incluido, el IVA no es del negocio).
export function marginPercent(price: number, cost: number, tax: { taxMode: string; taxRatePercent: number }) {
  const net = tax.taxMode === "INCLUIDO" && tax.taxRatePercent > 0 ? price / (1 + tax.taxRatePercent / 100) : price;
  if (!(net > 0)) return null;
  return Math.round(((net - cost) / net) * 1000) / 10;
}

export function marginIssue(margin: number | null): QualityKind | null {
  if (margin === null) return null;
  if (margin < 0) return "margen-negativo";
  if (margin < MIN_MARGIN_PERCENT) return "margen-bajo";
  return null;
}

export function hasPhoto(p: { imageUrl: string | null; imageUrls: string[] }) {
  return !!p.imageUrl?.trim() || p.imageUrls.some((u) => u.trim());
}

export function hasDescription(p: { onlineDescription: string | null; keyPoints: string[] }) {
  return (p.onlineDescription?.trim().length ?? 0) >= 20 || p.keyPoints.filter((k) => k.trim()).length >= 2;
}

// Días entre dos fechas "AAAA-MM-DD" (b − a).
export function daysBetweenKeys(a: string, b: string) {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

// Lotes con caducidad: lo vencido y lo que vence dentro de alertDays.
export function expiryIssues(lots: { date: string | null; quantity: number }[], today: string, alertDays: number) {
  let expired = 0;
  let soon = 0;
  let soonest: string | null = null;
  for (const lot of lots) {
    if (!lot.date || lot.quantity <= 0) continue;
    const left = daysBetweenKeys(today, lot.date);
    if (left < 0) expired += lot.quantity;
    else if (left <= alertDays) {
      soon += lot.quantity;
      if (!soonest || lot.date < soonest) soonest = lot.date;
    }
  }
  return { expired, soon, soonest };
}

export function sortIssues(issues: QualityIssue[]) {
  const order = new Map(QUALITY_KINDS.map((k, i) => [k, i]));
  return [...issues].sort(
    (a, b) =>
      order.get(a.kind)! - order.get(b.kind)! ||
      a.productName.localeCompare(b.productName, "es") ||
      (a.variantName ?? "").localeCompare(b.variantName ?? "", "es")
  );
}
