import type { StoreProduct, StoreVariant } from "./online-store";
import {
  ALL_SECTION_LABEL,
  classifySection,
  isOnSale,
  isSectionSlug,
  normalizeText,
  sectionLabel,
  sizesLabel,
  SIZES,
  STORE_SECTIONS,
  type SectionSlug,
  type Size,
} from "./store-taxonomy";

// Presentación de la tienda en línea (rediseño visual de Pata de Perro):
// solo decide cómo se ve, no precios ni existencias.

// Color de cada categoría (clases completas para Tailwind). En orden de
// contraste: las primeras categorías quedan en tonos bien distintos
// (durazno, verde, miel) antes de repetir familia.
const TINTS = ["bg-pdp-tint-1", "bg-pdp-tint-3", "bg-pdp-tint-2", "bg-pdp-tint-5", "bg-pdp-tint-4"] as const;

export function tintClass(index: number): (typeof TINTS)[number] {
  return TINTS[((index % TINTS.length) + TINTS.length) % TINTS.length];
}

// Dato rápido de la tarjeta (una sola etiqueta, corta): la condición si
// es de segunda mano, si no la talla, si no "Oferta", si no la sección.
export function productBadge(product: StoreProduct): string {
  if (product.secondHand) return "Segunda mano";
  const sizes = sizesLabel(productSizes(product));
  if (sizes) return sizes;
  if (product.onSale) return "Oferta";
  return product.section ? sectionLabel(product.section) : product.category;
}

// Etiqueta y destino del enlace a "su categoría" (migas del detalle).
export function productSectionLink(product: StoreProduct): { label: string; href: string } {
  if (product.section) return { label: sectionLabel(product.section), href: `/tienda?categoria=${product.section}` };
  if (product.onSale) return { label: sectionLabel("ofertas"), href: "/tienda?categoria=ofertas" };
  return { label: ALL_SECTION_LABEL, href: "/tienda" };
}

export function productSizes(product: StoreProduct): Size[] {
  return SIZES.filter((s) => product.variants.some((v) => v.size === s));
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
  { value: "destacados", label: "Destacados" },
  { value: "precio-asc", label: "Menor precio" },
  { value: "precio-desc", label: "Mayor precio" },
] as const;
export type SortValue = (typeof SORT_OPTIONS)[number]["value"];
export const DEFAULT_SORT: SortValue = "destacados";

export function parseSort(raw: string | null | undefined): SortValue {
  return SORT_OPTIONS.some((o) => o.value === raw) ? (raw as SortValue) : DEFAULT_SORT;
}

export const CONDITION_OPTIONS = [
  { value: "nuevo", label: "Nuevo" },
  { value: "segunda-mano", label: "Segunda mano" },
] as const;
export type Condition = (typeof CONDITION_OPTIONS)[number]["value"];

export type CatalogFilters = {
  // Sección de la tienda (null = Todo).
  section: SectionSlug | null;
  size: Size | null;
  condition: Condition | null;
  onlyAvailable: boolean;
  onlyFavorites: boolean;
  minPrice: number | null;
  maxPrice: number | null;
};

export const NO_FILTERS: CatalogFilters = {
  section: null,
  size: null,
  condition: null,
  onlyAvailable: false,
  onlyFavorites: false,
  minPrice: null,
  maxPrice: null,
};

// Precio que se muestra en la tarjeta ("Desde" si hay varios).
export function minPrice(product: StoreProduct): number {
  return Math.min(...product.variants.map((v) => v.price));
}

export function isAvailable(product: StoreProduct): boolean {
  return product.variants.some((v) => v.available > 0);
}

export function inSection(product: StoreProduct, section: SectionSlug | null): boolean {
  if (section === null) return true;
  return section === "ofertas" ? !!product.onSale : product.section === section;
}

// Secciones con algo disponible, en su orden fijo: las vacías no llevan
// chip ni aparecen en el menú.
export function availableSections(products: StoreProduct[]): { slug: SectionSlug; label: string }[] {
  const inStock = products.filter(isAvailable);
  return STORE_SECTIONS.filter((s) => inStock.some((p) => inSection(p, s.slug))).map((s) => ({ slug: s.slug, label: s.label }));
}

// Tallas que hay en estos productos (XS…XL); vacío = el filtro no aplica.
export function sizesIn(products: StoreProduct[]): Size[] {
  return SIZES.filter((s) => products.some((p) => p.variants.some((v) => v.size === s)));
}

// El filtro de condición solo tiene sentido con mezcla de nuevo y usado.
export function hasConditionMix(products: StoreProduct[]): boolean {
  return products.some((p) => p.secondHand) && products.some((p) => !p.secondHand);
}

// Filtros que de verdad aplican a la vista: una talla o condición elegida
// en otra sección se ignora (y no cuenta) donde no hay con qué filtrar.
export function effectiveFilters(products: StoreProduct[], filters: CatalogFilters): CatalogFilters {
  const view = products.filter((p) => inSection(p, filters.section));
  return {
    ...filters,
    size: filters.size && sizesIn(view).includes(filters.size) ? filters.size : null,
    condition: filters.condition && hasConditionMix(view) ? filters.condition : null,
  };
}

// Cuántos filtros del panel están puestos (la sección va aparte, en chips).
export function activeFilterCount(f: CatalogFilters): number {
  return [f.size !== null, f.condition !== null, f.onlyAvailable, f.onlyFavorites, f.minPrice !== null, f.maxPrice !== null].filter(
    Boolean
  ).length;
}

// Un producto entra al rango si alguna de sus opciones cae dentro.
function inPriceRange(product: StoreProduct, min: number | null, max: number | null): boolean {
  return product.variants.some((v) => (min === null || v.price >= min) && (max === null || v.price <= max));
}

const byName = new Intl.Collator("es-MX", { sensitivity: "base", numeric: true });

// Destacados: primero lo disponible, luego lo que tiene foto, luego lo que
// más se vende (piezas de los últimos 60 días); empates, por nombre.
function featuredScore(p: StoreProduct): [number, number, number] {
  return [isAvailable(p) ? 0 : 1, p.imageUrl ? 0 : 1, -(p.sold ?? 0)];
}

export function filterAndSortCatalog(
  products: StoreProduct[],
  filters: CatalogFilters,
  sort: SortValue,
  favorites: ReadonlySet<string>,
  matches: (p: StoreProduct) => boolean = () => true
): StoreProduct[] {
  const list = products.filter(
    (p) =>
      inSection(p, filters.section) &&
      (filters.size === null || p.variants.some((v) => v.size === filters.size)) &&
      (filters.condition === null || (filters.condition === "segunda-mano") === !!p.secondHand) &&
      (!filters.onlyAvailable || isAvailable(p)) &&
      (!filters.onlyFavorites || favorites.has(p.id)) &&
      inPriceRange(p, filters.minPrice, filters.maxPrice) &&
      matches(p)
  );
  // Orden estable; los agotados siempre al final.
  return list
    .map((p, i) => ({ p, i }))
    .sort((a, b) => {
      if (sort === "destacados") {
        const sa = featuredScore(a.p);
        const sb = featuredScore(b.p);
        for (let k = 0; k < sa.length; k++) if (sa[k] !== sb[k]) return sa[k] - sb[k];
      } else {
        const sold = Number(!isAvailable(a.p)) - Number(!isAvailable(b.p));
        if (sold !== 0) return sold;
        const diff = minPrice(a.p) - minPrice(b.p);
        if (diff !== 0) return sort === "precio-asc" ? diff : -diff;
      }
      // Empates: por nombre (en español, sin importar acentos).
      return byName.compare(a.p.name, b.p.name) || a.i - b.i;
    })
    .map(({ p }) => p);
}

// Búsqueda, filtros y orden viven en la URL (?q=&categoria=&talla=&
// condicion=&orden=&disponibles=1&favoritos=1&min=&max=): al volver del
// detalle el catálogo queda como estaba y se puede compartir el link.
export type CatalogState = { query: string; sort: SortValue; filters: CatalogFilters };

function parsePrice(raw: string | null | undefined): number | null {
  if (!raw || !/^\d{1,6}(\.\d{1,2})?$/.test(raw.trim())) return null;
  return Number(raw.trim());
}

// ?categoria= lleva el slug de la sección ("ropa"); los links viejos con el
// nombre de una categoría del sistema ("Ropa de segunda mano") se acomodan
// en su sección.
export function parseSection(raw: string | null | undefined): SectionSlug | null {
  if (!raw) return null;
  const value = raw.slice(0, 80);
  const slug = normalizeText(value).trim();
  if (isSectionSlug(slug)) return slug;
  return classifySection({ category: value, name: "" }) ?? (isOnSale(value) ? "ofertas" : null);
}

export function parseCatalogParams(params: Record<string, string | string[] | undefined>): CatalogState {
  const one = (k: string) => {
    const v = params[k];
    return (Array.isArray(v) ? v[0] : v) ?? null;
  };
  const size = one("talla")?.toUpperCase();
  const condition = one("condicion");
  return {
    query: (one("q") ?? "").slice(0, 80),
    sort: parseSort(one("orden")),
    filters: {
      section: parseSection(one("categoria")),
      size: SIZES.find((s) => s === size) ?? null,
      condition: CONDITION_OPTIONS.find((o) => o.value === condition)?.value ?? null,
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
  if (filters.section) p.set("categoria", filters.section);
  if (filters.size) p.set("talla", filters.size);
  if (filters.condition) p.set("condicion", filters.condition);
  if (sort !== DEFAULT_SORT) p.set("orden", sort);
  if (filters.onlyAvailable) p.set("disponibles", "1");
  if (filters.onlyFavorites) p.set("favoritos", "1");
  if (filters.minPrice !== null) p.set("min", String(filters.minPrice));
  if (filters.maxPrice !== null) p.set("max", String(filters.maxPrice));
  const s = p.toString();
  return s ? `?${s}` : "";
}
