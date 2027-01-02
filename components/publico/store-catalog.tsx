"use client";

import { LoyaltyStrip, type LoyaltyStripData } from "./loyalty-strip";
import { FlashCountdown } from "./flash-countdown";
import { StoreHero } from "./store-hero";
import { StoreHome } from "./store-home";
import { useStoreSearch } from "./store-search";
import type { StoreFact } from "@/lib/store-text";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ChevronLeft, Heart, PawPrint, Search, SlidersHorizontal, X } from "lucide-react";
import type { StoreCategoryPhotos, StoreCollection, StoreProduct } from "@/lib/online-store";
import { searchPredicate } from "@/lib/search";
import { cn } from "@/lib/utils";
import {
  activeFilterCount,
  availableCategories,
  brandsIn,
  catalogQueryString,
  categoryHref,
  CONDITION_OPTIONS,
  DEFAULT_SORT,
  DOG_SIZES,
  dogSizesIn,
  effectiveFilters,
  filterAndSortCatalog,
  hasConditionMix,
  NO_FILTERS,
  parseCatalogParams,
  resolveCategory,
  sizesIn,
  SORT_OPTIONS,
  subcategoriesIn,
  viewProducts,
  type CatalogFilters,
  type CatalogState,
  type Condition,
  type SortValue,
  tintClass,
} from "@/lib/store-look";
import { CategoryChips } from "./category-chips";
import { ProductCard } from "./product-card";
import { ProductPhoto } from "./product-photo";
import { useStoreFavorites } from "./store-favorites";
import { pdpPrimaryButton, pdpSecondaryButton } from "./pdp-field";
import { trackStoreEvent } from "./store-analytics";
import type { StoreBannerView } from "@/lib/store-banners-shared";

const ALL = "__todas";
type Pick<T extends string> = T | typeof ALL;
// En la fila de chips van colecciones y categorías: el prefijo las separa.
const COLLECTION = "coleccion:";
const CATEGORY = "categoria:";

// La tienda completa: portada, búsqueda, colecciones, categorías y favoritos
// (rediseño, fase 13). Es una sola página: la URL dice qué se ve.
//   portada   /tienda                    lo dibujado (store-home.tsx) y abajo todo el catálogo
//   buscar    ?buscar=1 o ?q=            campo de búsqueda, categorías y resultados
//   lista     ?categoria=, ?coleccion=,  título, filtros y productos
//             ?favoritos=1 o filtros
// Se filtra en el navegador (el catálogo de Pet Shop es chico) y el estado se
// refleja en la URL para que "volver" desde el detalle lo conserve.
export function StoreCatalog({
  products,
  collections = [],
  loyalty = null,
  loyaltyFacts = [],
  banners = [],
  bannerSeconds = 5,
  facts,
  categoryPhotos = {},
  points = null,
  whatsapp = null,
}: {
  products: StoreProduct[];
  collections?: StoreCollection[];
  // Carrusel de Diseño de tienda (portada, después de los tres datos).
  banners?: StoreBannerView[];
  bannerSeconds?: number;
  // Invitación a la tarjeta (sin sesión y con texto configurado).
  loyalty?: LoyaltyStripData | null;
  // Reglas y premios vigentes, para la portada.
  loyaltyFacts?: string[];
  // Los datos con ícono (lib/store-text.ts storeFacts).
  facts: StoreFact[];
  // Fotos elegidas para las categorías (Productos).
  categoryPhotos?: StoreCategoryPhotos;
  // Puntos del cliente con sesión abierta.
  points?: number | null;
  // Dígitos de WhatsApp para "¿Te lo conseguimos?".
  whatsapp?: string | null;
}) {
  // De la URL real (no de props del servidor): al volver con "atrás" Next
  // reusa la página en caché, pero la URL sí trae los filtros.
  const searchParams = useSearchParams();
  const categories = useMemo(() => availableCategories(products), [products]);
  const parse = (): CatalogState => {
    const state = parseCatalogParams(Object.fromEntries(searchParams));
    return { ...state, filters: { ...state.filters, category: resolveCategory(state.filters.category, categories) } };
  };
  const [initial] = useState<CatalogState>(parse);
  // Buscar abierto: se queda aunque se borre lo escrito.
  const [searching, setSearching] = useState(searchParams.has("buscar") || !!initial.query.trim());
  const [query, setQuery] = useState(initial.query);
  const [sort, setSort] = useState<SortValue>(initial.sort);
  const [filters, setFilters] = useState<CatalogFilters>(initial.filters);
  const [panelOpen, setPanelOpen] = useState(false);
  // Al quitar filtros, los campos de precio se vuelven a montar vacíos.
  const [priceKey, setPriceKey] = useState(0);
  const [announce, setAnnounce] = useState("");
  const favoriteIds = useStoreFavorites((s) => s.ids);
  const favorites = useMemo(() => new Set(favoriteIds), [favoriteIds]);
  // El mismo color que las tarjetas de esa categoría.
  const tintOf = useMemo(() => new Map(products.map((p) => [p.category, p.tint])), [products]);
  const panelId = useId();

  // Una categoría sin nada disponible (link viejo) se ve como Todo; una
  // talla, condición o tamaño que no aplica a la vista se ignora.
  const category = filters.category && categories.includes(filters.category) ? filters.category : null;
  const subcategories = category ? subcategoriesIn(products, category) : [];
  const subcategory = filters.subcategory && subcategories.includes(filters.subcategory) ? filters.subcategory : null;
  const activeCollection = (!category && collections.find((c) => c.slug === filters.collection)) || null;
  const scoped = { ...filters, category, subcategory, collection: activeCollection?.slug ?? null };
  const applied = effectiveFilters(products, scoped, collections);
  const view = viewProducts(products, scoped, collections);
  const viewSizes = sizesIn(view);
  const viewBrands = brandsIn(view);
  const viewDogSizes = dogSizesIn(view);
  const showCondition = hasConditionMix(view);
  const featuredCollection = collections.find((c) => c.featured) ?? null;

  // También por variante ("Fresa", "XL"); si lo escrito no encuentra nada,
  // se perdonan errores de dedo (lib/search.ts).
  // Lo que coincide se busca entre lo que la vista muestra (categoría,
  // filtros): un producto oculto no debe impedir los errores de dedo.
  const inView = filterAndSortCatalog(products, { ...applied, onlyAvailable: false }, sort, favorites, () => true, collections);
  const search = searchPredicate(query, inView, (p) => [
    p.name,
    p.brand,
    p.category,
    p.subcategory,
    p.description,
    ...p.variants.map((v) => v.name),
  ]);
  const visible = filterAndSortCatalog(products, applied, sort, favorites, search, collections);
  // Con "Ocultar agotados" puesto, ¿cuántos se están ocultando?
  const hiddenSoldOut = applied.onlyAvailable
    ? filterAndSortCatalog(products, { ...applied, onlyAvailable: false }, sort, favorites, search, collections).length -
      visible.length
    : 0;
  const panelFilters = activeFilterCount({ ...applied, onlyFavorites: false });
  const countText = visible.length === 1 ? "1 producto" : `${visible.length} productos`;

  // Analítica (lib/store-analytics.ts): lo buscado y cuántos productos de
  // toda la tienda encontró, cuando deja de escribir.
  // Si sale del catálogo antes (abre un producto), se manda al salir.
  const searchHits = query.trim().length >= 2 ? products.filter(search).length : 0;
  const pendingSearch = useRef<{ query: string; results: number } | null>(null);
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;
    pendingSearch.current = { query: q, results: searchHits };
    const timer = window.setTimeout(() => {
      pendingSearch.current = null;
      trackStoreEvent("BUSQUEDA", { query: q, results: searchHits });
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [query, searchHits]);
  useEffect(
    () => () => {
      if (pendingSearch.current) trackStoreEvent("BUSQUEDA", pendingSearch.current);
    },
    []
  );

  const qs = catalogQueryString({ query, sort, filters: applied }) || (searching ? "?buscar=1" : "");
  // Lo que esta página escribió en la URL y Next todavía no refleja.
  const written = useRef<{ qs: string; at: number }[]>([]);
  useEffect(() => {
    if (qs !== window.location.search) {
      written.current.push({ qs, at: Date.now() });
      window.history.replaceState(window.history.state, "", `${window.location.pathname}${qs}`);
    }
  }, [qs]);
  // Un enlace (barra de abajo, categorías, cuadros) o "atrás" estando ya en la
  // tienda: la URL cambia sin volver a montar la página.
  const urlQs = searchParams.toString();
  const seenQs = useRef(urlQs);
  useEffect(() => {
    if (seenQs.current === urlQs) return;
    seenQs.current = urlQs;
    const own = written.current.findIndex((w) => new URLSearchParams(w.qs).toString() === urlQs && Date.now() - w.at < 3000);
    if (own >= 0) {
      written.current.splice(0, own + 1);
      return;
    }
    written.current = [];
    const state = parse();
    setQuery(state.query);
    setSort(state.sort);
    setFilters(state.filters);
    setSearching(searchParams.has("buscar") || !!state.query.trim());
    setPanelOpen(false);
    setPriceKey((k) => k + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo cuando cambia la URL
  }, [urlQs]);

  // El buscador de la barra de arriba (computadora) escribe aquí mismo.
  // Lo escrito antes de que el catálogo estuviera listo no se pierde (salvo lo
  // que se quedó sin buscar en otra página).
  const searchInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onType = (text: string) => {
      setQuery(text);
      setSearching(!!text.trim());
    };
    const bar = useStoreSearch.getState();
    const early = (bar.typedIn === window.location.pathname && bar.text) || searchInput.current?.value;
    if (early) onType(early);
    useStoreSearch.setState({ onType });
    return () => useStoreSearch.setState({ onType: null, text: "", typedIn: null });
  }, []);
  useEffect(() => useStoreSearch.setState({ text: query }), [query]);

  const update = (patch: Partial<CatalogFilters>) => setFilters((f) => ({ ...f, ...patch }));
  const chooseRow = (value: string) =>
    update(
      value.startsWith(COLLECTION)
        ? { collection: value.slice(COLLECTION.length), category: null, subcategory: null }
        : { collection: null, category: value === ALL ? null : value.slice(CATEGORY.length), subcategory: null }
    );
  const resetPanel = () => {
    setFilters((f) => ({
      ...NO_FILTERS,
      category: f.category,
      subcategory: f.subcategory,
      collection: f.collection,
      onlyFavorites: f.onlyFavorites,
    }));
    setSort(DEFAULT_SORT);
    setPriceKey((k) => k + 1);
  };
  const sortLabel = SORT_OPTIONS.find((o) => o.value === sort)?.label;
  // Ofertas relámpago vigentes con existencias (lib/flash-offers.ts), en una
  // fila arriba del catálogo mientras no se busque ni se filtre.
  const flashProducts = products
    .filter((p) => p.flash && p.variants.some((v) => v.available > 0))
    .sort((a, b) => a.flash!.endsAt - b.flash!.endsAt);
  const anyFilter = !!query.trim() || panelFilters > 0 || filters.onlyFavorites || category !== null || activeCollection !== null;

  const screen = searching ? "buscar" : anyFilter ? "lista" : "portada";
  const title = filters.onlyFavorites
    ? "Tus favoritos"
    : (subcategory ?? category ?? activeCollection?.name ?? "Toda la tienda");

  // Al cambiar de pantalla sin cambiar de página, se empieza desde arriba.
  const lastScreen = useRef(screen);
  useEffect(() => {
    if (lastScreen.current === screen) return;
    lastScreen.current = screen;
    window.scrollTo(0, 0);
  }, [screen]);

  const notFound = query.trim() && panelFilters === 0 && !filters.onlyFavorites && !category && !activeCollection;

  return (
    <div data-vista={screen === "portada" ? "portada" : "lista"}>
      {screen === "portada" && (
        <StoreHome
          products={products}
          collections={collections}
          facts={facts}
          banners={banners}
          bannerSeconds={bannerSeconds}
          loyalty={loyalty}
          loyaltyFacts={loyaltyFacts}
          points={points}
          onAnnounce={setAnnounce}
        />
      )}
      {screen === "portada" && (flashProducts.length > 0 || featuredCollection) && (
        <div className={cn(WRAP, "flex flex-col gap-8 pb-8 md:gap-14 md:pb-14")}>
          {flashProducts.length > 0 && (
            <section aria-labelledby="ofertas-relampago" className="flex flex-col gap-4" data-testid="ofertas-relampago">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <h2 id="ofertas-relampago" className={SECTION_TITLE}>
                  Ofertas relámpago
                </h2>
                {new Set(flashProducts.map((p) => p.flash!.endsAt)).size === 1 && (
                  <FlashCountdown endsAt={flashProducts[0].flash!.endsAt} className="text-lg font-semibold" />
                )}
              </div>
              <ul className="pdp-scroll-x -mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0 [&>li]:w-[min(46%,220px)] [&>li]:flex-shrink-0 [&>li]:snap-start">
                {flashProducts.map((p) => (
                  <ProductCard key={p.id} product={p} onAdded={setAnnounce} onFavorite={setAnnounce} />
                ))}
              </ul>
            </section>
          )}
          {/* Colección destacada: la promociona. */}
          {featuredCollection && (
            <StoreHero
              promo={{
                title: featuredCollection.bannerTitle ?? `Colección ${featuredCollection.name}`,
                text: featuredCollection.bannerText,
                cta: featuredCollection.bannerCta ?? "Ver colección",
                onClick: () => chooseRow(COLLECTION + featuredCollection.slug),
              }}
            />
          )}
        </div>
      )}
      <div className={cn(WRAP, "flex flex-col gap-4 pb-8 md:pb-14", screen !== "portada" && "pt-3 md:pt-8")}>
        {screen === "portada" ? (
          <h2 className={SECTION_TITLE}>Toda la tienda</h2>
        ) : (
          <div className="flex items-center gap-3">
            <Link
              href="/tienda"
              aria-label="Volver a la tienda"
              className="-ml-1 inline-flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-full bg-pdp-surface md:hidden"
            >
              <ChevronLeft className="h-6 w-6" strokeWidth={2} aria-hidden="true" />
            </Link>
            <h1 className="min-w-0 break-words text-[27px] font-bold leading-8 tracking-[-0.5px] md:text-5xl md:leading-[52px]">
              {screen === "buscar" ? "¿Qué buscas?" : title}
            </h1>
          </div>
        )}
        {/* En computadora se escribe en la barra de arriba. */}
        {screen === "buscar" && (
          <div className="relative md:hidden">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-6 w-6 -translate-y-1/2" strokeWidth={2} aria-hidden="true" />
            <input
              ref={searchInput}
              type="search"
              aria-label="Buscar productos"
              autoComplete="off"
              enterKeyHint="search"
              maxLength={80}
              placeholder="Pelota, cama, suéter…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="h-[60px] w-full rounded-[20px] border-2 border-pdp-ink bg-pdp-surface pl-[52px] pr-4 text-lg text-pdp-ink placeholder:text-pdp-text-2"
            />
          </div>
        )}
        {screen === "buscar" && !query.trim() ? (
          <CategoryTiles products={products} categories={categories} photos={categoryPhotos} tintOf={tintOf} />
        ) : (
          <>
      {(categories.length > 1 || collections.length > 0) && (
        <CategoryChips
          label="Colecciones y categorías"
          options={[
            { value: ALL, label: "Todo" },
            ...collections.map((c) => ({ value: COLLECTION + c.slug, label: c.name, highlight: true })),
            ...categories.map((c) => ({ value: CATEGORY + c, label: c, tint: tintClass(tintOf.get(c) ?? 0) })),
          ]}
          value={activeCollection ? COLLECTION + activeCollection.slug : category ? CATEGORY + category : ALL}
          onChange={chooseRow}
        />
      )}
      {category && subcategories.length > 0 && (
        <CategoryChips
          label={`Tipo de ${category}`}
          size="sm"
          options={[{ value: ALL, label: "Todos" }, ...subcategories.map((c) => ({ value: c, label: c }))]}
          value={subcategory ?? ALL}
          onChange={(c) => update({ subcategory: c === ALL ? null : c })}
        />
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          aria-pressed={filters.onlyFavorites}
          onClick={() => update({ onlyFavorites: !filters.onlyFavorites })}
          className={cn(
            "inline-flex min-h-12 items-center gap-2 rounded-full border px-4 text-base font-medium",
            filters.onlyFavorites
              ? "border-pdp-ink bg-pdp-ink text-pdp-surface"
              : "border-pdp-border bg-pdp-surface text-pdp-ink hover:border-pdp-ink"
          )}
        >
          <Heart className={cn("h-4 w-4", filters.onlyFavorites && "fill-current")} strokeWidth={2} aria-hidden="true" />
          Favoritos{favoriteIds.length > 0 ? ` (${favoriteIds.length})` : ""}
        </button>
        <button
          type="button"
          aria-expanded={panelOpen}
          aria-controls={panelId}
          onClick={() => setPanelOpen((o) => !o)}
          className={cn(
            "inline-flex min-h-12 items-center gap-2 rounded-full border px-4 text-base font-medium text-pdp-ink",
            panelFilters > 0 || sort !== DEFAULT_SORT
              ? "border-pdp-ink bg-pdp-honey"
              : "border-pdp-border bg-pdp-surface hover:border-pdp-ink"
          )}
        >
          <SlidersHorizontal className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
          Filtrar y ordenar{panelFilters > 0 ? ` (${panelFilters})` : ""}
        </button>
      </div>

      <section
        id={panelId}
        aria-label="Filtrar y ordenar"
        className={cn("flex-col gap-5 rounded-pdp-panel bg-pdp-surface p-4", panelOpen ? "flex" : "hidden")}
      >
        <div className="flex flex-col gap-2">
          <h2 className="text-sm font-semibold">Ordenar por</h2>
          <CategoryChips options={SORT_OPTIONS} value={sort} onChange={setSort} label="Ordenar por" scroll={false} />
        </div>
        {/* Talla: solo si la vista tiene productos con talla. */}
        {viewSizes.length > 0 && (
          <div className="flex flex-col gap-2">
            <h2 className="text-sm font-semibold">Talla</h2>
            <CategoryChips<string>
              options={[{ value: ALL, label: "Todas" }, ...viewSizes.map((s) => ({ value: s, label: s }))]}
              value={applied.size ?? ALL}
              onChange={(v) => update({ size: v === ALL ? null : v })}
              label="Talla"
              scroll={false}
            />
          </div>
        )}
        {/* Marca: solo si la vista tiene productos con marca. */}
        {viewBrands.length > 0 && (
          <div className="flex flex-col gap-2">
            <h2 className="text-sm font-semibold">Marca</h2>
            <CategoryChips<string>
              options={[{ value: ALL, label: "Todas" }, ...viewBrands.map((b) => ({ value: b, label: b }))]}
              value={applied.brand ?? ALL}
              onChange={(v) => update({ brand: v === ALL ? null : v })}
              label="Marca"
              scroll={false}
            />
          </div>
        )}
        {/* Condición: solo con mezcla de nuevo y segunda mano. */}
        {showCondition && (
          <div className="flex flex-col gap-2">
            <h2 className="text-sm font-semibold">Condición</h2>
            <CategoryChips<Pick<Condition>>
              options={[{ value: ALL, label: "Todos" }, ...CONDITION_OPTIONS]}
              value={applied.condition ?? ALL}
              onChange={(v) => update({ condition: v === ALL ? null : v })}
              label="Condición"
              scroll={false}
            />
          </div>
        )}
        {/* Tamaño de perro: varios a la vez; solo si la vista lo tiene. */}
        {viewDogSizes.length > 0 && (
          <fieldset>
            <legend className="mb-2 text-sm font-semibold">Tamaño de perro</legend>
            <div className="flex flex-wrap gap-2">
              {DOG_SIZES.filter((d) => viewDogSizes.includes(d.value)).map((d) => {
                const on = applied.dogSizes.includes(d.value);
                return (
                  <button
                    key={d.value}
                    type="button"
                    aria-pressed={on}
                    onClick={() =>
                      update({ dogSizes: on ? applied.dogSizes.filter((v) => v !== d.value) : [...applied.dogSizes, d.value] })
                    }
                    className={cn(
                      "inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-medium",
                      on
                        ? "border-pdp-ink bg-pdp-ink text-pdp-surface"
                        : "border-pdp-border bg-pdp-surface text-pdp-ink hover:border-pdp-ink"
                    )}
                  >
                    {d.label}
                  </button>
                );
              })}
            </div>
          </fieldset>
        )}
        <fieldset>
          <legend className="mb-1 text-sm font-semibold">Disponibilidad</legend>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
            <input
              type="checkbox"
              className="h-5 w-5"
              checked={filters.onlyAvailable}
              onChange={(e) => update({ onlyAvailable: e.target.checked })}
            />
            Ocultar agotados
          </label>
        </fieldset>
        <fieldset>
          <legend className="mb-2 text-sm font-semibold">Precio</legend>
          <div className="flex items-end gap-3" key={priceKey}>
            <PriceInput label="Desde" initial={filters.minPrice} onChange={(v) => update({ minPrice: v })} />
            <span className="pb-3 text-pdp-text-2" aria-hidden="true">
              –
            </span>
            <PriceInput label="Hasta" initial={filters.maxPrice} onChange={(v) => update({ maxPrice: v })} />
          </div>
        </fieldset>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={cn(pdpPrimaryButton, "h-12 flex-1 whitespace-nowrap")} onClick={() => setPanelOpen(false)}>
            Ver {countText}
          </button>
          <button type="button" className={cn(pdpSecondaryButton, "h-12")} onClick={resetPanel}>
            Quitar filtros
          </button>
        </div>
      </section>

      <p className="text-base text-pdp-text-2" aria-live="polite">
        {countText}
        {sort !== DEFAULT_SORT ? ` · ${sortLabel}` : ""}
      </p>
      {visible.length === 0 ? (
        <div className="flex flex-col items-start gap-3 py-6 text-lg leading-[26px]">
          <p>
            {filters.onlyFavorites && favoriteIds.length === 0 ? (
              "Aún no tienes favoritos. Toca el corazón de un producto para guardarlo aquí."
            ) : hiddenSoldOut > 0 ? (
              "Lo que buscas está agotado por ahora."
            ) : notFound ? (
              <>
                No tenemos “{query.trim()}”.
                {whatsapp && (
                  <>
                    {" "}
                    ¿Te lo conseguimos?{" "}
                    <a
                      href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(`Hola, busco ${query.trim()}.`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4"
                    >
                      Escríbenos
                    </a>
                  </>
                )}
              </>
            ) : (
              "Nada por aquí todavía."
            )}
          </p>
          {hiddenSoldOut > 0 && (
            <button type="button" className={cn(pdpSecondaryButton, "h-12")} onClick={() => update({ onlyAvailable: false })}>
              Ver también los agotados
            </button>
          )}
          {anyFilter && (
            <button
              type="button"
              className={cn(pdpSecondaryButton, "h-12 gap-2")}
              onClick={() => {
                setQuery("");
                setSearching(false);
                setFilters(NO_FILTERS);
                setPriceKey((k) => k + 1);
              }}
            >
              <X className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
              Ver todos los productos
            </button>
          )}
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
          {visible.map((p, i) => (
            <ProductCard key={p.id} product={p} eager={screen !== "portada" && i < 4} onAdded={setAnnounce} onFavorite={setAnnounce} />
          ))}
        </ul>
      )}
          </>
        )}
        {screen !== "portada" && <LoyaltyStrip data={loyalty} />}
      </div>
      <p className="sr-only" role="status">
        {announce}
      </p>
    </div>
  );
}

const WRAP = "mx-auto w-full max-w-[1200px] px-4 md:px-6";
const SECTION_TITLE = "text-[38px] font-bold leading-10 tracking-[-0.7px] md:text-[52px] md:leading-[55px]";

// Buscar sin nada escrito: las categorías con su foto.
function CategoryTiles({
  products,
  categories,
  photos,
  tintOf,
}: {
  products: StoreProduct[];
  categories: string[];
  // La que se eligió en Productos; si no, la de su primer producto.
  photos: StoreCategoryPhotos;
  tintOf: Map<string, number>;
}) {
  return (
    <section aria-labelledby="buscar-categorias" className="flex flex-col gap-3 pt-2">
      <h2 id="buscar-categorias" className="text-[22px] font-bold">
        Categorías
      </h2>
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {categories.map((c) => {
          const first = products.find((p) => p.category === c && p.imageUrl && p.variants.some((v) => v.available > 0));
          const image = photos[c]?.imageUrl ?? first?.imageUrl;
          const cutout = photos[c] ? photos[c].cutoutUrl : image && first?.cutouts?.[image];
          return (
            <li key={c} className="pdp-sube">
              <Link
                href={categoryHref(c)}
                className={cn("pdp-toca flex min-h-[84px] items-center gap-2.5 rounded-[20px] p-3", tintClass(tintOf.get(c) ?? 0))}
              >
                {image ? (
                  <ProductPhoto url={image} cutout={cutout} loading="lazy" pad="" className="h-[58px] w-[58px] flex-shrink-0 rounded-[14px]" />
                ) : (
                  <PawPrint className="h-8 w-8 flex-shrink-0" strokeWidth={2} aria-hidden="true" />
                )}
                <span className="min-w-0 hyphens-auto break-words text-[17px] font-semibold leading-5">{c}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// Monto en pesos; vacío = sin límite.
function PriceInput({ label, initial, onChange }: { label: string; initial: number | null; onChange: (v: number | null) => void }) {
  const id = useId();
  const [text, setText] = useState(initial === null ? "" : String(initial));
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1">
      <label htmlFor={id} className="text-sm text-pdp-text-2">
        {label}
      </label>
      <div className="relative">
        <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-pdp-text-2" aria-hidden="true">
          $
        </span>
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          value={text}
          onChange={(e) => {
            const raw = e.target.value.replace(/[^\d.]/g, "").slice(0, 9);
            setText(raw);
            const n = Number(raw);
            onChange(raw === "" || !Number.isFinite(n) ? null : n);
          }}
          className="h-12 w-full rounded-pdp-input border border-pdp-border-input bg-pdp-surface pl-8 pr-3 text-base text-pdp-ink focus:border-pdp-ink focus:outline-none"
        />
      </div>
    </div>
  );
}
