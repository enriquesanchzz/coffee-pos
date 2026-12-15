import type { StoreProduct, StoreVariant } from "./online-store";

// Presentación de la tienda en línea (rediseño visual de Pata de Perro):
// solo decide cómo se ve, no precios ni existencias.

// Color de cada categoría (clases completas para Tailwind). En orden de
// contraste: las primeras categorías quedan en tonos bien distintos
// (durazno, verde, miel) antes de repetir familia.
const TINTS = ["bg-pdp-tint-1", "bg-pdp-tint-3", "bg-pdp-tint-2", "bg-pdp-tint-5", "bg-pdp-tint-4"] as const;

export function tintClass(index: number): (typeof TINTS)[number] {
  return TINTS[((index % TINTS.length) + TINTS.length) % TINTS.length];
}

export function isSecondHand(category: string): boolean {
  return /segunda\s+mano/i.test(category);
}

// Texto de la etiqueta de la tarjeta.
export function categoryBadge(category: string): string {
  return isSecondHand(category) ? "Segunda mano" : category;
}

// "+" en la tarjeta: solo con una sola presentación y con existencias (con
// tallas u opciones hay que elegir en el detalle).
export function quickAddVariant(product: StoreProduct): StoreVariant | null {
  if (product.variants.length !== 1) return null;
  const [variant] = product.variants;
  return variant.available > 0 ? variant : null;
}

export function piecesLabel(count: number): string {
  return count === 1 ? "1 pieza" : `${count} piezas`;
}

// Total del carrito con los precios conocidos (las variantes que ya no se
// venden en línea no suman).
export function cartTotal(lines: { variantId: string; quantity: number }[], prices: Map<string, number>): number {
  const cents = lines.reduce((sum, l) => {
    const price = prices.get(l.variantId);
    return price === undefined ? sum : sum + Math.round(price * 100) * l.quantity;
  }, 0);
  return cents / 100;
}

// Orden y filtros del catálogo (en el navegador: el catálogo es chico).
export const SORT_OPTIONS = [
  { value: "recomendados", label: "Recomendados" },
  { value: "precio-asc", label: "Precio: menor a mayor" },
  { value: "precio-desc", label: "Precio: mayor a menor" },
  { value: "nombre-asc", label: "Nombre: de la A a la Z" },
  { value: "nombre-desc", label: "Nombre: de la Z a la A" },
] as const;
export type SortValue = (typeof SORT_OPTIONS)[number]["value"];

export function parseSort(raw: string | null | undefined): SortValue {
  return SORT_OPTIONS.some((o) => o.value === raw) ? (raw as SortValue) : "recomendados";
}

export type CatalogFilters = {
  category: string | null;
  onlyAvailable: boolean;
  onlyFavorites: boolean;
  minPrice: number | null;
  maxPrice: number | null;
};

export const NO_FILTERS: CatalogFilters = { category: null, onlyAvailable: false, onlyFavorites: false, minPrice: null, maxPrice: null };

// Precio que se muestra en la tarjeta ("Desde" si hay varios).
export function minPrice(product: StoreProduct): number {
  return Math.min(...product.variants.map((v) => v.price));
}

export function isAvailable(product: StoreProduct): boolean {
  return product.variants.some((v) => v.available > 0);
}

// Cuántos filtros del panel están puestos (la categoría va aparte, en chips).
export function activeFilterCount(f: CatalogFilters): number {
  return [f.onlyAvailable, f.onlyFavorites, f.minPrice !== null, f.maxPrice !== null].filter(Boolean).length;
}

// Un producto entra al rango si alguna de sus opciones cae dentro.
function inPriceRange(product: StoreProduct, min: number | null, max: number | null): boolean {
  return product.variants.some((v) => (min === null || v.price >= min) && (max === null || v.price <= max));
}

const byName = new Intl.Collator("es-MX", { sensitivity: "base", numeric: true });

export function filterAndSortCatalog(
  products: StoreProduct[],
  filters: CatalogFilters,
  sort: SortValue,
  favorites: ReadonlySet<string>,
  matches: (p: StoreProduct) => boolean = () => true
): StoreProduct[] {
  const list = products.filter(
    (p) =>
      (filters.category === null || p.category === filters.category) &&
      (!filters.onlyAvailable || isAvailable(p)) &&
      (!filters.onlyFavorites || favorites.has(p.id)) &&
      inPriceRange(p, filters.minPrice, filters.maxPrice) &&
      matches(p)
  );
  // Orden estable. Los agotados siempre van al final, con cualquier orden
  // (auditoría 15/12/2026). "Recomendados": destacados primero, luego los
  // más recientes.
  return list
    .map((p, i) => ({ p, i }))
    .sort((a, b) => {
      const sold = Number(!isAvailable(a.p)) - Number(!isAvailable(b.p));
      if (sold !== 0) return sold;
      if (sort === "recomendados") {
        const featured = Number(b.p.featured) - Number(a.p.featured);
        if (featured !== 0) return featured;
        const recent = b.p.createdAt - a.p.createdAt;
        if (recent !== 0) return recent;
      } else if (sort === "precio-asc" || sort === "precio-desc") {
        const diff = minPrice(a.p) - minPrice(b.p);
        if (diff !== 0) return sort === "precio-asc" ? diff : -diff;
      } else {
        const diff = byName.compare(a.p.name, b.p.name);
        if (diff !== 0) return sort === "nombre-asc" ? diff : -diff;
      }
      return a.i - b.i;
    })
    .map(({ p }) => p);
}

// Búsqueda, filtros y orden viven en la URL (?q=&categoria=&orden=&
// disponibles=1&favoritos=1&min=&max=): al volver del detalle el catálogo
// queda como estaba y se puede compartir el link.
export type CatalogState = { query: string; sort: SortValue; filters: CatalogFilters };

function parsePrice(raw: string | null | undefined): number | null {
  if (!raw || !/^\d{1,6}(\.\d{1,2})?$/.test(raw.trim())) return null;
  return Number(raw.trim());
}

export function parseCatalogParams(params: Record<string, string | string[] | undefined>): CatalogState {
  const one = (k: string) => {
    const v = params[k];
    return (Array.isArray(v) ? v[0] : v) ?? null;
  };
  return {
    query: (one("q") ?? "").slice(0, 80),
    sort: parseSort(one("orden")),
    filters: {
      category: one("categoria")?.slice(0, 80) || null,
      onlyAvailable: one("disponibles") === "1",
      onlyFavorites: one("favoritos") === "1",
      minPrice: parsePrice(one("min")),
      maxPrice: parsePrice(one("max")),
    },
  };
}

export function catalogQueryString({ query, sort, filters }: CatalogState): string {
  const p = new URLSearchParams();
  if (query.trim()) p.set("q", query.trim());
  if (filters.category) p.set("categoria", filters.category);
  if (sort !== "recomendados") p.set("orden", sort);
  if (filters.onlyAvailable) p.set("disponibles", "1");
  if (filters.onlyFavorites) p.set("favoritos", "1");
  if (filters.minPrice !== null) p.set("min", String(filters.minPrice));
  if (filters.maxPrice !== null) p.set("max", String(filters.maxPrice));
  const s = p.toString();
  return s ? `?${s}` : "";
}
