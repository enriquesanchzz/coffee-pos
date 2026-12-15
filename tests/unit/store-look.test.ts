import { test } from "node:test";
import assert from "node:assert/strict";
import {
  activeFilterCount,
  cartTotal,
  catalogQueryString,
  categoryBadge,
  filterAndSortCatalog,
  isSecondHand,
  NO_FILTERS,
  parseCatalogParams,
  parseSort,
  piecesLabel,
  quickAddVariant,
  tintClass,
} from "../../lib/store-look";
import type { StoreProduct } from "../../lib/online-store";

function product(variants: StoreProduct["variants"]): StoreProduct {
  return { id: "p", name: "Pelota", imageUrl: null, images: [], description: null, category: "Juguetes", tint: 0, featured: false, createdAt: 0, variants };
}

test("cada categoría tiene su tinte y se repiten después de 5", () => {
  assert.equal(tintClass(0), "bg-pdp-tint-1");
  assert.equal(tintClass(1), "bg-pdp-tint-3");
  assert.equal(tintClass(4), "bg-pdp-tint-4");
  assert.equal(tintClass(5), "bg-pdp-tint-1");
  assert.equal(tintClass(-1), "bg-pdp-tint-4");
});

test("segunda mano", () => {
  assert.equal(isSecondHand("Ropa de segunda mano"), true);
  assert.equal(isSecondHand("Juguetes"), false);
  assert.equal(categoryBadge("Ropa de segunda mano"), "Segunda mano");
  assert.equal(categoryBadge("Accesorios para perro"), "Accesorios para perro");
});

test("el + de la tarjeta solo con una presentación disponible", () => {
  assert.equal(quickAddVariant(product([{ id: "v", name: "Única", price: 99, available: 2 }]))?.id, "v");
  assert.equal(quickAddVariant(product([{ id: "v", name: "Única", price: 99, available: 0 }])), null);
  assert.equal(
    quickAddVariant(
      product([
        { id: "a", name: "Chica", price: 99, available: 2 },
        { id: "b", name: "Grande", price: 129, available: 2 },
      ])
    ),
    null
  );
});

test("total y piezas del carrito", () => {
  const prices = new Map([
    ["a", 129.5],
    ["b", 0.1],
  ]);
  assert.equal(cartTotal([{ variantId: "a", quantity: 2 }, { variantId: "b", quantity: 3 }], prices), 259.3);
  // Las que ya no se venden en línea no suman.
  assert.equal(cartTotal([{ variantId: "zz", quantity: 1 }], prices), 0);
  assert.equal(piecesLabel(1), "1 pieza");
  assert.equal(piecesLabel(3), "3 piezas");
});

function item(
  id: string,
  name: string,
  prices: [number, number][],
  category = "Juguetes",
  { featured = false, createdAt = 0 }: { featured?: boolean; createdAt?: number } = {}
): StoreProduct {
  return {
    id,
    name,
    tint: 0,
    featured,
    createdAt,
    imageUrl: null,
    images: [],
    description: null,
    category,
    variants: prices.map(([price, available], i) => ({ id: `${id}${i}`, name: `o${i}`, price, available })),
  };
}

// a el más viejo, d el más nuevo; b destacado; c agotado.
const CATALOG = [
  item("a", "Pelota", [[129, 2]], "Juguetes", { createdAt: 1 }),
  item("b", "árbol rascador", [[450, 1]], "Accesorios", { featured: true, createdAt: 2 }),
  item("c", "Cuerda", [[89, 0]], "Juguetes", { createdAt: 3 }),
  item("d", "Collar", [[150, 3], [200, 0]], "Accesorios", { createdAt: 4 }),
];

test("ordenar por nombre ignora acentos y mayúsculas, con los agotados al final", () => {
  const ids = (s: Parameters<typeof filterAndSortCatalog>[2]) => filterAndSortCatalog(CATALOG, NO_FILTERS, s, new Set()).map((p) => p.id);
  assert.deepEqual(ids("nombre-asc"), ["b", "d", "a", "c"]);
  assert.deepEqual(ids("nombre-desc"), ["a", "d", "b", "c"]);
});

test("recomendados: destacados, luego los más recientes y los agotados al final", () => {
  const ids = filterAndSortCatalog(CATALOG, NO_FILTERS, "recomendados", new Set()).map((p) => p.id);
  assert.deepEqual(ids, ["b", "d", "a", "c"]);
  // Un agotado destacado y nuevo sigue yendo al final.
  const soldFeatured = [...CATALOG, item("e", "Hueso", [[50, 0]], "Juguetes", { featured: true, createdAt: 9 })];
  assert.deepEqual(filterAndSortCatalog(soldFeatured, NO_FILTERS, "recomendados", new Set()).map((p) => p.id), ["b", "d", "a", "e", "c"]);
});

test("ordenar por precio usa el menor y deja los agotados al final", () => {
  const ids = (s: Parameters<typeof filterAndSortCatalog>[2]) => filterAndSortCatalog(CATALOG, NO_FILTERS, s, new Set()).map((p) => p.id);
  assert.deepEqual(ids("precio-asc"), ["a", "d", "b", "c"]);
  assert.deepEqual(ids("precio-desc"), ["b", "d", "a", "c"]);
});

test("filtros: categoría, disponibles, favoritos y rango de precio", () => {
  const run = (f: Partial<typeof NO_FILTERS>, favs: string[] = []) =>
    filterAndSortCatalog(CATALOG, { ...NO_FILTERS, ...f }, "recomendados", new Set(favs)).map((p) => p.id);
  assert.deepEqual(run({ category: "Accesorios" }), ["b", "d"]);
  assert.deepEqual(run({ onlyAvailable: true }), ["b", "d", "a"]);
  assert.deepEqual(run({ onlyFavorites: true }, ["c", "d"]), ["d", "c"]);
  // El collar entra por su opción de $200 aunque empiece en $150.
  assert.deepEqual(run({ minPrice: 180 }), ["b", "d"]);
  assert.deepEqual(run({ maxPrice: 130 }), ["a", "c"]);
  assert.equal(activeFilterCount({ ...NO_FILTERS, category: "x", onlyAvailable: true, maxPrice: 5 }), 2);
  assert.equal(parseSort("precio-desc"), "precio-desc");
  assert.equal(parseSort("<script>"), "recomendados");
});

test("filtros en la URL: ida y vuelta, y basura fuera", () => {
  const state = parseCatalogParams({ q: "pelota", categoria: "Juguetes", orden: "precio-asc", disponibles: "1", min: "50", max: "abc" });
  assert.deepEqual(state.filters, { category: "Juguetes", onlyAvailable: true, onlyFavorites: false, minPrice: 50, maxPrice: null });
  assert.equal(catalogQueryString(state), "?q=pelota&categoria=Juguetes&orden=precio-asc&disponibles=1&min=50");
  assert.equal(catalogQueryString(parseCatalogParams({})), "");
  assert.equal(parseCatalogParams({ orden: ["nombre-desc", "x"] }).sort, "nombre-desc");
});
