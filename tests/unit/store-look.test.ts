import { test } from "node:test";
import assert from "node:assert/strict";
import {
  activeFilterCount,
  cartTotal,
  catalogQueryString,
  availableSections,
  effectiveFilters,
  filterAndSortCatalog,
  hasConditionMix,
  NO_FILTERS,
  parseCatalogParams,
  parseSort,
  piecesLabel,
  productBadge,
  productSectionLink,
  quickAddVariant,
  sizesIn,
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
  section: StoreProduct["section"] = "juguetes",
  extra: Partial<StoreProduct> = {}
): StoreProduct {
  return {
    id,
    name,
    tint: 0,
    featured: false,
    createdAt: 0,
    imageUrl: null,
    images: [],
    description: null,
    category: "Cat",
    section,
    variants: prices.map(([price, available], i) => ({ id: `${id}${i}`, name: `o${i}`, price, available })),
    ...extra,
  };
}

const CATALOG = [
  item("a", "Pelota", [[129, 2]]),
  item("b", "árbol rascador", [[450, 1]], "paseo"),
  item("c", "Cuerda", [[89, 0]]),
  item("d", "Collar", [[150, 3], [200, 0]], "paseo"),
];

test("destacados: disponibles, luego con foto, luego los que más se venden", () => {
  const list = [
    item("agotado", "A", [[10, 0]], "juguetes", { imageUrl: "x", sold: 99 }),
    item("sinfoto", "B", [[10, 1]], "juguetes", { sold: 50 }),
    item("foto-poco", "C", [[10, 1]], "juguetes", { imageUrl: "x", sold: 1 }),
    item("foto-mucho", "D", [[10, 1]], "juguetes", { imageUrl: "x", sold: 8 }),
  ];
  assert.deepEqual(
    filterAndSortCatalog(list, NO_FILTERS, "destacados", new Set()).map((p) => p.id),
    ["foto-mucho", "foto-poco", "sinfoto", "agotado"]
  );
  // La marca "Destacado" de Productos va antes que la foto y las ventas;
  // a igualdad, lo más nuevo primero.
  const marked = [
    ...list,
    item("marcado", "E", [[10, 1]], "juguetes", { featured: true }),
    item("nuevo", "F", [[10, 1]], "juguetes", { imageUrl: "x", sold: 1, createdAt: 5 }),
  ];
  assert.deepEqual(
    filterAndSortCatalog(marked, NO_FILTERS, "destacados", new Set()).map((p) => p.id),
    ["marcado", "foto-mucho", "nuevo", "foto-poco", "sinfoto", "agotado"]
  );
});

test("ordenar por precio usa el menor y deja los agotados al final", () => {
  const ids = (s: Parameters<typeof filterAndSortCatalog>[2]) => filterAndSortCatalog(CATALOG, NO_FILTERS, s, new Set()).map((p) => p.id);
  assert.deepEqual(ids("precio-asc"), ["a", "d", "b", "c"]);
  assert.deepEqual(ids("precio-desc"), ["b", "d", "a", "c"]);
});

test("filtros: categoría, disponibles, favoritos y rango de precio", () => {
  const run = (f: Partial<typeof NO_FILTERS>, favs: string[] = []) =>
    filterAndSortCatalog(CATALOG, { ...NO_FILTERS, ...f }, "precio-desc", new Set(favs)).map((p) => p.id).sort();
  assert.deepEqual(run({ section: "paseo" }), ["b", "d"]);
  assert.deepEqual(run({ onlyAvailable: true }), ["a", "b", "d"]);
  assert.deepEqual(run({ section: "ofertas" }), []);
  assert.deepEqual(run({ onlyFavorites: true }, ["c", "d"]), ["c", "d"]);
  // El collar entra por su opción de $200 aunque empiece en $150.
  assert.deepEqual(run({ minPrice: 180 }), ["b", "d"]);
  assert.deepEqual(run({ maxPrice: 130 }), ["a", "c"]);
  assert.equal(activeFilterCount({ ...NO_FILTERS, section: "ropa", size: "M", onlyAvailable: true, maxPrice: 5 }), 3);
  assert.equal(parseSort("precio-desc"), "precio-desc");
  assert.equal(parseSort("<script>"), "destacados");
  // Órdenes que ya no existen (links viejos) vuelven a Destacados.
  assert.equal(parseSort("recomendados"), "destacados");
  assert.equal(parseSort("nombre-asc"), "destacados");
});

test("filtros en la URL: ida y vuelta, y basura fuera", () => {
  const state = parseCatalogParams({
    q: "pelota",
    categoria: "ropa",
    talla: "m",
    condicion: "segunda-mano",
    orden: "precio-asc",
    disponibles: "1",
    min: "50",
    max: "abc",
  });
  assert.deepEqual(state.filters, {
    section: "ropa",
    size: "M",
    condition: "segunda-mano",
    onlyAvailable: true,
    onlyFavorites: false,
    minPrice: 50,
    maxPrice: null,
  });
  assert.equal(catalogQueryString(state), "?q=pelota&categoria=ropa&talla=M&condicion=segunda-mano&orden=precio-asc&disponibles=1&min=50");
  assert.equal(catalogQueryString(parseCatalogParams({})), "");
  assert.equal(parseCatalogParams({ orden: ["precio-desc", "x"] }).sort, "precio-desc");
  // Links viejos con el nombre de una categoría del sistema caen en su sección.
  assert.equal(parseCatalogParams({ categoria: "Ropa de segunda mano" }).filters.section, "ropa");
  assert.equal(parseCatalogParams({ categoria: "Liquidación" }).filters.section, "ofertas");
  assert.equal(parseCatalogParams({ categoria: "Otra cosa" }).filters.section, null);
  assert.equal(parseCatalogParams({ talla: "XXXL", condicion: "rota" }).filters.size, null);
});

const sized = (id: string, section: StoreProduct["section"], sizes: ("XS" | "S" | "M" | "L" | "XL" | null)[], extra: Partial<StoreProduct> = {}) => ({
  ...item(id, id, sizes.map(() => [100, 1] as [number, number]), section, extra),
  variants: sizes.map((size, i) => ({ id: `${id}${i}`, name: size ?? "Única", price: 100, available: 1, size })),
});

test("secciones vacías no tienen chip; Ofertas se suma a la sección", () => {
  const list = [
    sized("sueter", "ropa", ["S", "M"]),
    sized("cama", "camas", ["L"]),
    { ...item("jabon", "jabon", [[50, 0]], "limpieza") },
    item("pelota", "pelota", [[30, 2]], "juguetes", { onSale: true }),
    item("otro", "otro", [[30, 2]], null),
  ];
  assert.deepEqual(
    availableSections(list).map((s) => s.label),
    ["Ropa", "Juguetes", "Camas", "Ofertas"]
  );
  assert.deepEqual(availableSections([]), []);
});

test("talla y condición solo donde aplican", () => {
  const list = [
    sized("sueter", "ropa", ["S", "M"]),
    sized("usado", "ropa", ["XL"], { secondHand: true }),
    sized("cama", "camas", ["L"]),
    item("spray", "spray", [[80, 3]], "limpieza"),
  ];
  assert.deepEqual(sizesIn(list.filter((p) => p.section === "ropa")), ["S", "M", "XL"]);
  assert.deepEqual(sizesIn(list.filter((p) => p.section === "limpieza")), []);
  assert.equal(hasConditionMix(list.filter((p) => p.section === "ropa")), true);
  assert.equal(hasConditionMix(list.filter((p) => p.section === "camas")), false);

  const run = (f: Partial<typeof NO_FILTERS>) =>
    filterAndSortCatalog(list, effectiveFilters(list, { ...NO_FILTERS, ...f }), "destacados", new Set()).map((p) => p.id);
  assert.deepEqual(run({ section: "ropa", size: "M" }), ["sueter"]);
  assert.deepEqual(run({ section: "ropa", condition: "segunda-mano" }), ["usado"]);
  assert.deepEqual(run({ section: "ropa", condition: "nuevo" }), ["sueter"]);
  // En Limpieza la talla elegida antes no aplica: se ignora.
  assert.deepEqual(run({ section: "limpieza", size: "M" }), ["spray"]);
  assert.equal(effectiveFilters(list, { ...NO_FILTERS, section: "camas", condition: "nuevo" }).condition, null);
});

test("dato rápido de la tarjeta y enlace a su sección", () => {
  assert.equal(productBadge(sized("u", "ropa", ["M"], { secondHand: true })), "Segunda mano");
  assert.equal(productBadge(sized("t", "ropa", ["S", "L", "M"])), "Tallas S–L");
  assert.equal(productBadge(sized("c", "camas", ["L"])), "Talla L");
  assert.equal(productBadge(item("o", "o", [[1, 1]], "juguetes", { onSale: true })), "Oferta");
  assert.equal(productBadge(item("j", "j", [[1, 1]], "juguetes")), "Juguetes");
  assert.equal(productBadge(item("x", "x", [[1, 1]], null)), "Cat");
  assert.deepEqual(productSectionLink(item("j", "j", [[1, 1]], "juguetes")), { label: "Juguetes", href: "/tienda?categoria=juguetes" });
  assert.deepEqual(productSectionLink(item("x", "x", [[1, 1]], null)), { label: "Todo", href: "/tienda" });
});
