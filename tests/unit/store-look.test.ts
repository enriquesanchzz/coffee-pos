import { test } from "node:test";
import assert from "node:assert/strict";
import {
  activeFilterCount,
  availableCategories,
  cartTotal,
  catalogQueryString,
  dogSizesIn,
  effectiveFilters,
  filterAndSortCatalog,
  needTiles,
  NO_FILTERS,
  parseCatalogParams,
  parseSort,
  piecesLabel,
  productBadge,
  productCategoryLinks,
  productMeta,
  quickAddVariant,
  resolveCategory,
  sizesIn,
  starProducts,
  subcategoriesIn,
  tintClass,
  treatProducts,
  uniquePieces,
} from "../../lib/store-look";
import type { StoreCollection, StoreProduct } from "../../lib/online-store";

// Sin "Ocultar agotados" (que viene prendido por defecto).
const ALL_FILTERS = { ...NO_FILTERS, onlyAvailable: false };

function item(
  id: string,
  name: string,
  prices: [number, number][],
  category = "Juguetes",
  extra: Partial<StoreProduct> & { sizes?: (string | null)[] } = {},
): StoreProduct {
  const { sizes = [], ...rest } = extra;
  return {
    id,
    name,
    imageUrl: null,
    images: [],
    description: null,
    category,
    categoryShort: category,
    subcategory: null,
    tint: 0,
    dogSizes: [],
    collections: [],
    secondHand: false,
    featured: false,
    sold: 0,
    createdAt: 0,
    condition: null,
    conditionNote: null,
    breedExamples: [],
    chewLevel: null,
    tagline: null,
    brand: null,
    allergens: [],
    keyPoints: [],
    variants: prices.map(([price, available], i) => ({
      id: `${id}${i}`,
      name: `o${i}`,
      price,
      available,
      size: sizes[i] ?? null,
      neckCm: null,
      chestCm: null,
      backCm: null,
      weightMinKg: null,
      weightMaxKg: null,
    })),
    ...rest,
  };
}

test("cada categoría tiene su tinte y se repiten después de 5", () => {
  assert.equal(tintClass(0), "bg-pdp-tint-1");
  assert.equal(tintClass(1), "bg-pdp-tint-3");
  assert.equal(tintClass(4), "bg-pdp-tint-4");
  assert.equal(tintClass(5), "bg-pdp-tint-1");
  assert.equal(tintClass(-1), "bg-pdp-tint-4");
});

test("el + de la tarjeta solo con una presentación disponible", () => {
  assert.equal(quickAddVariant(item("p", "Pelota", [[99, 2]]))?.id, "p0");
  assert.equal(quickAddVariant(item("p", "Pelota", [[99, 0]])), null);
  assert.equal(
    quickAddVariant(
      item("p", "Pelota", [
        [99, 2],
        [129, 2],
      ]),
    ),
    null,
  );
});

test("total y piezas del carrito", () => {
  const prices = new Map([
    ["a", 129.5],
    ["b", 0.1],
  ]);
  assert.equal(
    cartTotal(
      [
        { variantId: "a", quantity: 2 },
        { variantId: "b", quantity: 3 },
      ],
      prices,
    ),
    259.3,
  );
  // Las que ya no se venden en línea no suman.
  assert.equal(cartTotal([{ variantId: "zz", quantity: 1 }], prices), 0);
  assert.equal(piecesLabel(1), "1 pieza");
  assert.equal(piecesLabel(3), "3 piezas");
});

test("tarjeta: pieza única, segunda mano, categoría y talla; migas", () => {
  const ropa = item("r", "Suéter", [[100, 1]], "Ropa de segunda mano", {
    categoryShort: "Segunda mano",
    subcategory: "Suéteres",
  });
  const usado = {
    ...ropa,
    secondHand: true,
    variants: [{ ...ropa.variants[0], size: "3" }],
  };
  assert.equal(productBadge(usado), "Pieza única");
  assert.equal(productMeta(usado), "Suéteres · Talla 3");
  // Dos piezas (o ya agotada): segunda mano, sin "Pieza única".
  assert.equal(
    productBadge({
      ...usado,
      variants: [{ ...usado.variants[0], available: 2 }],
    }),
    "Segunda mano",
  );
  assert.equal(
    productBadge({
      ...usado,
      variants: [{ ...usado.variants[0], available: 0 }],
    }),
    "Segunda mano",
  );
  // Sin subcategoría: el nombre corto, salvo que repita la etiqueta.
  const sinSub = {
    ...usado,
    subcategory: null,
    variants: [{ ...usado.variants[0], available: 2 }],
  };
  assert.equal(productMeta(sinSub), "Talla 3");
  const collar = item(
    "c",
    "Collar",
    [
      [100, 1],
      [120, 1],
    ],
    "Accesorios",
    { sizes: ["M", "S"] },
  );
  assert.equal(productBadge(collar), null);
  assert.equal(productMeta(collar), "Accesorios · Tallas S–M");
  assert.equal(productBadge(ropa), null);
  assert.equal(productMeta(item("j", "Pelota", [[50, 1]])), "Juguetes");
  assert.deepEqual(productCategoryLinks(ropa), [
    {
      label: "Ropa de segunda mano",
      href: "/tienda?categoria=Ropa+de+segunda+mano",
    },
    {
      label: "Suéteres",
      href: "/tienda?categoria=Ropa+de+segunda+mano&sub=Su%C3%A9teres",
    },
  ]);
});

const CATALOG = [
  item("a", "Pelota", [[129, 2]]),
  item("b", "árbol rascador", [[450, 1]], "Accesorios"),
  item("c", "Cuerda", [[89, 0]]),
  item(
    "d",
    "Collar",
    [
      [150, 3],
      [200, 0],
    ],
    "Accesorios",
  ),
];

test("destacados: disponibles, marcados, con foto, más vendidos y más nuevos", () => {
  const list = [
    item("agotado", "A", [[10, 0]], "Juguetes", {
      imageUrl: "x",
      sold: 99,
      featured: true,
    }),
    item("sinfoto", "B", [[10, 1]], "Juguetes", { sold: 50 }),
    item("foto-poco", "C", [[10, 1]], "Juguetes", { imageUrl: "x", sold: 1 }),
    item("foto-mucho", "D", [[10, 1]], "Juguetes", { imageUrl: "x", sold: 8 }),
    item("marcado", "E", [[10, 1]], "Juguetes", { featured: true }),
    item("nuevo", "F", [[10, 1]], "Juguetes", {
      imageUrl: "x",
      sold: 1,
      createdAt: 5,
    }),
  ];
  assert.deepEqual(
    filterAndSortCatalog(list, ALL_FILTERS, "destacados", new Set()).map(
      (p) => p.id,
    ),
    ["marcado", "foto-mucho", "nuevo", "foto-poco", "sinfoto", "agotado"],
  );
});

test("ordenar por precio usa el menor y deja los agotados al final", () => {
  const ids = (s: Parameters<typeof filterAndSortCatalog>[2]) =>
    filterAndSortCatalog(CATALOG, ALL_FILTERS, s, new Set()).map((p) => p.id);
  assert.deepEqual(ids("precio-asc"), ["a", "d", "b", "c"]);
  assert.deepEqual(ids("precio-desc"), ["b", "d", "a", "c"]);
  assert.equal(parseSort("precio-desc"), "precio-desc");
  assert.equal(parseSort("nombre-asc"), "destacados");
});

test("filtros: categoría, disponibles, favoritos y rango de precio", () => {
  const run = (f: Partial<typeof NO_FILTERS>, favs: string[] = []) =>
    filterAndSortCatalog(
      CATALOG,
      { ...ALL_FILTERS, ...f },
      "precio-desc",
      new Set(favs),
    )
      .map((p) => p.id)
      .sort();
  assert.deepEqual(run({ category: "Accesorios" }), ["b", "d"]);
  assert.deepEqual(run({ onlyAvailable: true }), ["a", "b", "d"]);
  assert.deepEqual(run({ onlyFavorites: true }, ["c", "d"]), ["c", "d"]);
  // El collar entra por su opción de $200 aunque empiece en $150.
  assert.deepEqual(run({ minPrice: 180 }), ["b", "d"]);
  assert.deepEqual(run({ maxPrice: 130 }), ["a", "c"]);
  // "Ocultar agotados" prendido es lo normal: no cuenta; apagado sí.
  assert.equal(activeFilterCount(NO_FILTERS), 0);
  assert.equal(
    activeFilterCount({ ...NO_FILTERS, category: "x", maxPrice: 5 }),
    1,
  );
  assert.equal(
    activeFilterCount({ ...NO_FILTERS, onlyAvailable: false, size: "2" }),
    2,
  );
});

test("categorías: solo con algo disponible, y los links viejos se acomodan", () => {
  assert.deepEqual(availableCategories(CATALOG), ["Accesorios", "Juguetes"]);
  const names = ["Juguetes", "Ropa de segunda mano"];
  assert.equal(resolveCategory("ropa", names), "Ropa de segunda mano");
  assert.equal(resolveCategory("JUGUETES", names), "Juguetes");
  assert.equal(
    resolveCategory("Ropa de Segunda Mano", names),
    "Ropa de segunda mano",
  );
  assert.equal(resolveCategory("camas", names), "camas");
  assert.equal(resolveCategory(null, names), null);
});

test("filtros en la URL: ida y vuelta, y basura fuera", () => {
  const state = parseCatalogParams({
    q: "pelota",
    categoria: "Ropa",
    sub: "Vestidos",
    talla: "3",
    condicion: "segunda-mano",
    perro: "mini,enorme,CHICO",
    orden: "precio-asc",
    disponibles: "0",
    min: "50",
    max: "abc",
  });
  assert.deepEqual(state.filters, {
    category: "Ropa",
    subcategory: "Vestidos",
    collection: null,
    size: "3",
    condition: "segunda-mano",
    brand: null,
    dogSizes: ["MINI", "CHICO"],
    onlyAvailable: false,
    onlyFavorites: false,
    minPrice: 50,
    maxPrice: null,
  });
  assert.equal(
    catalogQueryString(state),
    "?q=pelota&categoria=Ropa&sub=Vestidos&talla=3&condicion=segunda-mano&perro=mini%2Cchico&orden=precio-asc&disponibles=0&min=50",
  );
  // Sin nada: agotados ocultos y URL limpia.
  assert.equal(parseCatalogParams({}).filters.onlyAvailable, true);
  assert.equal(catalogQueryString(parseCatalogParams({})), "");
  assert.equal(
    parseCatalogParams({ orden: ["precio-desc", "x"] }).sort,
    "precio-desc",
  );
  assert.equal(
    parseCatalogParams({ condicion: "<x>" }).filters.condition,
    null,
  );
  // Subcategoría sin categoría no aplica; colección y categoría no van juntas.
  assert.equal(
    parseCatalogParams({ sub: "Vestidos" }).filters.subcategory,
    null,
  );
  assert.equal(
    parseCatalogParams({ categoria: "Ropa", coleccion: "navidad" }).filters
      .collection,
    null,
  );
  assert.equal(
    catalogQueryString(parseCatalogParams({ coleccion: "navidad" })),
    "?coleccion=navidad",
  );
});

test("subcategorías, tallas, condición, tamaño de perro y colecciones", () => {
  const list = [
    item("v1", "Vestido rojo", [[200, 1]], "Ropa", {
      subcategory: "Vestidos",
      sizes: ["3"],
      collections: ["navidad"],
      secondHand: true,
    }),
    item("v2", "Vestido azul", [[180, 1]], "Ropa", {
      subcategory: "Vestidos",
      sizes: ["XL"],
    }),
    item("s1", "Suéter", [[150, 1]], "Ropa", {
      subcategory: "Suéteres y sudaderas",
      sizes: ["10"],
    }),
    item("s2", "Sudadera", [[90, 0]], "Ropa", {
      subcategory: "Suéteres y sudaderas",
      sizes: ["2"],
    }),
    item("s3", "Chaleco", [[90, 0]], "Ropa", {
      subcategory: "Chalecos",
      sizes: ["4"],
    }),
    item("j1", "Pelota", [[60, 1]], "Juguetes", {
      dogSizes: ["MINI", "CHICO"],
    }),
    item("j2", "Cuerda", [[300, 1]], "Juguetes", {
      dogSizes: ["GRANDE"],
      collections: ["navidad"],
    }),
  ];
  const ids = (
    f: Partial<typeof NO_FILTERS>,
    collections: StoreCollection[] = [],
  ) =>
    filterAndSortCatalog(
      list,
      { ...NO_FILTERS, ...f },
      "precio-asc",
      new Set(),
      () => true,
      collections,
    ).map((p) => p.id);
  // Chalecos solo tiene un agotado: sin chip.
  assert.deepEqual(subcategoriesIn(list, "Ropa"), [
    "Suéteres y sudaderas",
    "Vestidos",
  ]);
  assert.deepEqual(subcategoriesIn(list, "Juguetes"), []);
  assert.deepEqual(sizesIn(list), ["2", "3", "4", "10", "XL"]);
  assert.deepEqual(dogSizesIn(list), ["MINI", "CHICO", "GRANDE"]);
  // Agotados ocultos por defecto.
  assert.deepEqual(
    ids({ category: "Ropa", subcategory: "Suéteres y sudaderas" }),
    ["s1"],
  );
  assert.deepEqual(
    ids({
      category: "Ropa",
      subcategory: "Suéteres y sudaderas",
      onlyAvailable: false,
    }),
    ["s1", "s2"],
  );
  assert.deepEqual(ids({ size: "XL" }), ["v2"]);
  assert.deepEqual(ids({ condition: "segunda-mano" }), ["v1"]);
  assert.deepEqual(ids({ dogSizes: ["CHICO", "GRANDE"] }), ["j1", "j2"]);
  // En Juguetes no hay tallas ni mezcla de condición: esos filtros no aplican.
  const applied = effectiveFilters(list, {
    ...NO_FILTERS,
    category: "Juguetes",
    size: "XL",
    condition: "nuevo",
    dogSizes: ["GRANDE"],
  });
  assert.equal(applied.size, null);
  assert.equal(applied.condition, null);
  assert.deepEqual(applied.dogSizes, ["GRANDE"]);
  const navidad: StoreCollection = {
    slug: "navidad",
    name: "Navidad",
    featured: true,
    maxPrice: null,
    bannerTitle: null,
    bannerText: null,
    bannerCta: null,
    needProductIds: null,
  };
  const regalos: StoreCollection = {
    slug: "regalos",
    name: "Regalos por menos de $100",
    featured: false,
    maxPrice: 100,
    bannerTitle: null,
    bannerText: null,
    bannerCta: null,
    needProductIds: null,
  };
  assert.deepEqual(ids({ collection: "navidad" }, [navidad, regalos]), [
    "v1",
    "j2",
  ]);
  assert.deepEqual(ids({ collection: "regalos" }, [navidad, regalos]), ["j1"]);
  // Una colección que ya terminó (no viene en la lista) no filtra.
  assert.equal(ids({ collection: "verano" }, [navidad]).length, 5);
});

test("portada: hasta 3 destacados con existencias; sin destacados, los primeros", () => {
  const list = [
    item("a", "A", [[10, 1]], "Juguetes", { featured: true, sold: 1 }),
    item("b", "B", [[10, 0]], "Juguetes", { featured: true }),
    item("c", "C", [[10, 1]], "Juguetes", { featured: true, sold: 5 }),
    item("d", "D", [[10, 1]], "Juguetes", { featured: true }),
    item("e", "E", [[10, 1]], "Juguetes", { featured: true }),
    item("f", "F", [[10, 1]], "Juguetes", { sold: 99 }),
  ];
  assert.deepEqual(starProducts(list).map((p) => p.id), ["c", "a", "d"]);
  const none = list.map((p) => ({ ...p, featured: false }));
  assert.deepEqual(starProducts(none).map((p) => p.id), ["f", "c", "a"]);
  assert.deepEqual(starProducts([list[1]]), []);
});

test("portada: para consentirlo no repite la estrella ni las piezas únicas si alcanza", () => {
  const unique = item("u", "U", [[10, 1]], "Ropa", { secondHand: true });
  const list = [...["a", "b", "c", "d", "e"].map((id) => item(id, id, [[10, 3]])), unique];
  assert.deepEqual(treatProducts(list, 8, new Set(["a"])).map((p) => p.id), ["b", "c", "d", "e"]);
  // Sin la estrella quedarían menos de 4: se incluye.
  assert.equal(treatProducts(list, 8, new Set(["a", "b"])).length, 5);
  assert.equal(treatProducts(list, 2).length, 2);
  assert.deepEqual(uniquePieces([...list, item("v", "V", [[10, 0]], "Ropa", { secondHand: true })]).map((p) => p.id), ["u"]);
});

test("portada: ¿qué necesita hoy? pide dos colecciones marcadas con algo a la venta", () => {
  const list = [
    item("a", "A", [[10, 0]], "Camas", { imageUrl: "/a.png" }),
    item("b", "B", [[10, 1]], "Camas", { imageUrl: "/b.png" }),
    item("c", "C", [[10, 1]]),
  ];
  const need = (slug: string, needProductIds: string[] | null): StoreCollection => ({
    slug,
    name: slug,
    featured: false,
    maxPrice: null,
    bannerTitle: null,
    bannerText: null,
    bannerCta: null,
    needProductIds,
  });
  assert.deepEqual(needTiles(list, [need("dormir", ["a", "b"]), need("jugar", ["c"]), need("otra", null)]), [
    { slug: "dormir", name: "dormir", imageUrl: "/b.png", cutoutUrl: null },
    { slug: "jugar", name: "jugar", imageUrl: null, cutoutUrl: null },
  ]);
  assert.deepEqual(needTiles(list, [need("dormir", ["a", "b"]), need("vacia", ["a"])]), []);
});
