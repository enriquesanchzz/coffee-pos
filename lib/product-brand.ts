// Marca de un producto (Product.brand): filtro "Marca" y ficha de la tienda
// en línea, y datos para Google. Módulo puro.
export const BRAND_LENGTH = 60;

// Sin espacios de más; vacío = sin marca.
export function normalizeBrand(raw: string | null | undefined): string | null {
  const brand = (raw ?? "").replace(/\s+/g, " ").trim();
  if (brand.length > BRAND_LENGTH) throw new Error(`La marca puede tener hasta ${BRAND_LENGTH} caracteres.`);
  return brand || null;
}

const byName = new Intl.Collator("es-MX", { sensitivity: "base", numeric: true });

// Marcas distintas, en orden, para sugerirlas al capturar.
export function brandList(brands: readonly (string | null | undefined)[]): string[] {
  return [...new Set(brands.filter((b): b is string => !!b))].sort(byName.compare);
}
