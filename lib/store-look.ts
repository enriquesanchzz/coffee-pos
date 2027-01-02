import { isUniquePiece } from "./store-sheet";
import type { StoreCollection, StoreProduct, StoreVariant } from "./online-store";
import { BRAND_LENGTH, brandList } from "./product-brand";
import { compareSizes, normalizeText, sizesLabel } from "./store-taxonomy";

// Presentación de la tienda en línea (rediseño visual de Pata de Perro):
// solo decide cómo se ve, no precios ni existencias.

// Color de cada categoría (clases completas para Tailwind). En orden de
// contraste: las primeras categorías quedan en tonos bien distintos
// (durazno, verde, miel) antes de repetir familia.
const TINTS = ["bg-pdp-tint-1", "bg-pdp-tint-3", "bg-pdp-tint-2", "bg-pdp-tint-5", "bg-pdp-tint-4"] as const;

export function tintClass(index: number): (typeof TINTS)[number] {
  return TINTS[((index % TINTS.length) + TINTS.length) % TINTS.length];
}

const byName = new Intl.Collator("es-MX", { sensitivity: "base", numeric: true });

export function productSizes(product: StoreProduct): string[] {
  return [...new Set(product.variants.map((v) => v.size).filter((s): s is string => !!s))].sort(compareSizes);
}

// Etiqueta sobre la foto de la tarjeta: "Pieza única" (segunda mano con
// una sola pieza), "Segunda mano", o nada.
export function productBadge(product: StoreProduct): string | null {
  if (isUniquePiece(product)) return "Pieza única";
  if (product.secondHand) return "Segunda mano";
  return null;
}

// Línea de la tarjeta bajo la foto (completa, puede ocupar 2 renglones):
// subcategoría o nombre corto de la categoría, y la talla.
// "Suéteres y sudaderas · Talla 3", "Juguetes", "Accesorios · Tallas S–M".
export function productMeta(product: StoreProduct): string {
  const badge = productBadge(product);
  const kind = product.subcategory ?? product.categoryShort;
  return [kind === badge ? null : kind, sizesLabel(productSizes(product))].filter(Boolean).join(" · ");
}

// Dirección de una categoría: también su página para Google (lib/store-seo.ts).
export function categoryHref(category: string, subcategory?: string | null) {
  const p = new URLSearchParams({ categoria: category });
  if (subcategory) p.set("sub", subcategory);
  return `/tienda?${p}`;
}

// Migas del detalle: su categoría y, si tiene, su subcategoría.
export function productCategoryLinks(product: StoreProduct): { label: string; href: string }[] {
  const links = [{ label: product.category, href: categoryHref(product.category) }];
  if (product.subcategory) links.push({ label: product.subcategory, href: categoryHref(product.category, product.subcategory) });
  return links;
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

// Tamaño de perro (Product.dogSizes), de chico a grande.
export const DOG_SIZES = [
  { value: "MINI", label: "Mini" },
  { value: "CHICO", label: "Chico" },
  { value: "MEDIANO", label: "Mediano" },
  { value: "GRANDE", label: "Grande" },
] as const;
export type DogSizeValue = (typeof DOG_SIZES)[number]["value"];

// category y collection se eligen en la misma fila de chips (una u otra);
// subcategory solo con category. onlyAvailable viene prendido.
export type CatalogFilters = {
  category: string | null;
  subcategory: string | null;
  collection: string | null;
  size: string | null;
  condition: Condition | null;
  brand: string | null;
  dogSizes: DogSizeValue[];
  onlyAvailable: boolean;
  onlyFavorites: boolean;
  minPrice: number | null;
  maxPrice: number | null;
};

export const NO_FILTERS: CatalogFilters = {
  category: null,
  subcategory: null,
  collection: null,
  size: null,
  condition: null,
  brand: null,
  dogSizes: [],
  onlyAvailable: true,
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

export function inCollection(product: StoreProduct, collection: StoreCollection): boolean {
  if (collection.maxPrice !== null) return minPrice(product) <= collection.maxPrice;
  return product.collections.includes(collection.slug);
}

// Categorías principales con algo disponible, por nombre: las que no
// tienen nada a la venta no llevan chip.
export function availableCategories(products: StoreProduct[]): string[] {
  return [...new Set(products.filter(isAvailable).map((p) => p.category))].sort(byName.compare);
}

// Subcategorías de una categoría con algo disponible.
export function subcategoriesIn(products: StoreProduct[], category: string): string[] {
  return [
    ...new Set(products.filter((p) => p.category === category && p.subcategory && isAvailable(p)).map((p) => p.subcategory!)),
  ].sort(byName.compare);
}

// Un ?categoria= puede venir de un link viejo o escrito a mano: se acepta
// sin importar mayúsculas ni acentos, o el inicio del nombre ("ropa" →
// "Ropa de segunda mano").
export function resolveCategory(raw: string | null, categories: readonly string[]): string | null {
  if (!raw) return null;
  const wanted = normalizeText(raw).trim();
  if (!wanted) return null;
  return (
    categories.find((c) => normalizeText(c) === wanted) ?? categories.find((c) => normalizeText(c).startsWith(wanted)) ?? raw
  );
}

// Tallas que hay en estos productos, en orden; vacío = el filtro no aplica.
export function sizesIn(products: StoreProduct[]): string[] {
  return [...new Set(products.flatMap(productSizes))].sort(compareSizes);
}

export function dogSizesIn(products: StoreProduct[]): DogSizeValue[] {
  const all = new Set(products.flatMap((p) => p.dogSizes));
  return DOG_SIZES.map((d) => d.value).filter((v) => all.has(v));
}

// Marcas que hay en estos productos, por nombre; vacío = el filtro no aplica.
export function brandsIn(products: StoreProduct[]): string[] {
  return brandList(products.map((p) => p.brand));
}

// El filtro de condición solo tiene sentido con mezcla de nuevo y usado.
export function hasConditionMix(products: StoreProduct[]): boolean {
  return products.some((p) => p.secondHand) && products.some((p) => !p.secondHand);
}

function findCollection(filters: CatalogFilters, collections: readonly StoreCollection[]) {
  return filters.collection ? collections.find((c) => c.slug === filters.collection) : undefined;
}

function inGroup(p: StoreProduct, f: CatalogFilters, collection: StoreCollection | undefined): boolean {
  return (
    (f.category === null || p.category === f.category) &&
    (f.subcategory === null || p.subcategory === f.subcategory) &&
    // Una colección que ya no está vigente no filtra (link viejo).
    (!collection || inCollection(p, collection))
  );
}

// Los productos de la vista (colección o categoría elegida), sin los demás
// filtros: de ahí salen las opciones de Talla, Condición y Tamaño de perro.
export function viewProducts(
  products: StoreProduct[],
  filters: CatalogFilters,
  collections: readonly StoreCollection[] = []
): StoreProduct[] {
  const collection = findCollection(filters, collections);
  return products.filter((p) => inGroup(p, filters, collection));
}

// Filtros que de verdad aplican a la vista: una talla, condición o tamaño
// elegidos en otra categoría se ignoran (y no cuentan) donde no hay con
// qué filtrar.
export function effectiveFilters(
  products: StoreProduct[],
  filters: CatalogFilters,
  collections: readonly StoreCollection[] = []
): CatalogFilters {
  const view = viewProducts(products, filters, collections);
  const dogSizes = dogSizesIn(view);
  const brand = filters.brand ? normalizeText(filters.brand) : null;
  return {
    ...filters,
    size: filters.size && sizesIn(view).includes(filters.size) ? filters.size : null,
    condition: filters.condition && hasConditionMix(view) ? filters.condition : null,
    // De un link escrito a mano: sin importar mayúsculas ni acentos.
    brand: (brand && brandsIn(view).find((b) => normalizeText(b) === brand)) || null,
    dogSizes: filters.dogSizes.filter((d) => dogSizes.includes(d)),
  };
}

// Cuántos filtros del panel están puestos (colección y categoría van
// aparte, en chips). "Ocultar agotados" cuenta solo si se apagó.
export function activeFilterCount(f: CatalogFilters): number {
  return [
    f.size !== null,
    f.condition !== null,
    f.brand !== null,
    f.dogSizes.length > 0,
    !f.onlyAvailable,
    f.onlyFavorites,
    f.minPrice !== null,
    f.maxPrice !== null,
  ].filter(Boolean).length;
}

// Un producto entra al rango si alguna de sus opciones cae dentro.
function inPriceRange(product: StoreProduct, min: number | null, max: number | null): boolean {
  return product.variants.some((v) => (min === null || v.price >= min) && (max === null || v.price <= max));
}

// Destacados: con existencias, marcados como Destacado en Productos, con
// foto, más vendidos y, al final, los más nuevos.
function featuredScore(p: StoreProduct): number[] {
  return [isAvailable(p) ? 0 : 1, p.featured ? 0 : 1, p.imageUrl ? 0 : 1, -p.sold, -p.createdAt];
}

export function filterAndSortCatalog(
  products: StoreProduct[],
  filters: CatalogFilters,
  sort: SortValue,
  favorites: ReadonlySet<string>,
  matches: (p: StoreProduct) => boolean = () => true,
  collections: readonly StoreCollection[] = []
): StoreProduct[] {
  const collection = findCollection(filters, collections);
  const list = products.filter(
    (p) =>
      inGroup(p, filters, collection) &&
      (filters.size === null || p.variants.some((v) => v.size === filters.size)) &&
      (filters.condition === null || (filters.condition === "segunda-mano") === p.secondHand) &&
      (filters.brand === null || p.brand === filters.brand) &&
      (filters.dogSizes.length === 0 || p.dogSizes.some((d) => filters.dogSizes.includes(d))) &&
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

// Búsqueda, filtros y orden viven en la URL (?q=&categoria=&sub=&
// coleccion=&talla=&condicion=&marca=&perro=mini,chico&orden=&disponibles=0&
// favoritos=1&min=&max=): al volver del detalle el catálogo queda como
// estaba y se puede compartir el link. "disponibles=0" muestra también los
// agotados.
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
  const category = one("categoria")?.slice(0, 80) || null;
  const condition = one("condicion");
  const dogSizes = [...new Set((one("perro") ?? "").split(",").map((s) => s.trim().toUpperCase()))].filter(
    (s): s is DogSizeValue => DOG_SIZES.some((d) => d.value === s)
  );
  return {
    query: (one("q") ?? "").slice(0, 80),
    sort: parseSort(one("orden")),
    filters: {
      category,
      subcategory: (category && one("sub")?.slice(0, 80)) || null,
      collection: category ? null : one("coleccion")?.slice(0, 80) || null,
      size: one("talla")?.trim().slice(0, 12) || null,
      condition: CONDITION_OPTIONS.find((o) => o.value === condition)?.value ?? null,
      brand: one("marca")?.trim().slice(0, BRAND_LENGTH) || null,
      dogSizes,
      onlyAvailable: one("disponibles") !== "0",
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
  if (filters.category && filters.subcategory) p.set("sub", filters.subcategory);
  if (!filters.category && filters.collection) p.set("coleccion", filters.collection);
  if (filters.size) p.set("talla", filters.size);
  if (filters.condition) p.set("condicion", filters.condition);
  if (filters.brand) p.set("marca", filters.brand);
  if (filters.dogSizes.length > 0) p.set("perro", filters.dogSizes.map((d) => d.toLowerCase()).join(","));
  if (sort !== DEFAULT_SORT) p.set("orden", sort);
  if (!filters.onlyAvailable) p.set("disponibles", "0");
  if (filters.onlyFavorites) p.set("favoritos", "1");
  if (filters.minPrice !== null) p.set("min", String(filters.minPrice));
  if (filters.maxPrice !== null) p.set("max", String(filters.maxPrice));
  const s = p.toString();
  return s ? `?${s}` : "";
}

// ── Portada (rediseño, fase 13) ──────────────────────────────────────────

const STAR_PRODUCTS = 3;

function inStoreOrder(products: StoreProduct[]): StoreProduct[] {
  return filterAndSortCatalog(products, NO_FILTERS, DEFAULT_SORT, new Set());
}

// Productos estrella: hasta 3 destacados con existencias; sin destacados,
// los primeros del catálogo.
export function starProducts(products: StoreProduct[]): StoreProduct[] {
  const available = inStoreOrder(products);
  const featured = available.filter((p) => p.featured);
  return (featured.length > 0 ? featured : available).slice(0, STAR_PRODUCTS);
}

// "Para consentirlo hoy": los primeros con existencias. Las piezas únicas
// tienen su propia sección ("Solo hay una") y los de `shown` (la estrella) ya
// se vieron arriba; solo se repiten si sin ellos no se llena una fila.
const TREAT_ROW = 4;

export function treatProducts(products: StoreProduct[], limit: number, shown: ReadonlySet<string> = new Set()): StoreProduct[] {
  const available = inStoreOrder(products);
  const common = available.filter((p) => !isUniquePiece(p));
  const base = common.length > 0 ? common : available;
  const fresh = base.filter((p) => !shown.has(p.id));
  return (fresh.length >= TREAT_ROW ? fresh : base).slice(0, limit);
}

// La foto principal, sin fondo si ya está recortada (lib/photo-cutouts.ts).
export function mainPhoto(product: Pick<StoreProduct, "imageUrl" | "cutouts">): string | null {
  return product.imageUrl && (product.cutouts?.[product.imageUrl] ?? product.imageUrl);
}

// "Solo hay una": segunda mano con una sola pieza.
export function uniquePieces(products: StoreProduct[]): StoreProduct[] {
  return inStoreOrder(products).filter(isUniquePiece);
}

// "¿Qué necesita hoy?": colecciones marcadas con algo a la venta, con la foto
// del primer producto con existencias. Con menos de dos, no hay sección.
export type NeedTile = { slug: string; name: string; imageUrl: string | null; cutoutUrl: string | null };

export function needTiles(products: StoreProduct[], collections: readonly StoreCollection[]): NeedTile[] {
  const byId = new Map(products.map((p) => [p.id, p]));
  const tiles = collections.flatMap((c) => {
    const available = (c.needProductIds ?? []).map((id) => byId.get(id)).filter((p): p is StoreProduct => !!p && isAvailable(p));
    if (available.length === 0) return [];
    const imageUrl = available.find((p) => p.imageUrl)?.imageUrl ?? null;
    const cutoutUrl = imageUrl ? (available.find((p) => p.imageUrl === imageUrl)?.cutouts?.[imageUrl] ?? null) : null;
    return [{ slug: c.slug, name: c.name, imageUrl, cutoutUrl }];
  });
  return tiles.length < 2 ? [] : tiles;
}
