"use client";

import { LoyaltyStrip, type LoyaltyStripData } from "./loyalty-strip";
import { FlashCountdown } from "./flash-countdown";
import { hasCatCategory, StoreHero } from "./store-hero";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Fragment, useEffect, useId, useMemo, useRef, useState } from "react";
import { Heart, Search, SlidersHorizontal, Sparkles, X } from "lucide-react";
import type { StoreCollection, StoreProduct } from "@/lib/online-store";
import { searchPredicate } from "@/lib/search";
import { cn, formatCurrency } from "@/lib/utils";
import {
  activeFilterCount,
  availableCategories,
  brandsIn,
  cartTotal,
  catalogQueryString,
  CONDITION_OPTIONS,
  DEFAULT_SORT,
  DOG_SIZES,
  dogSizesIn,
  effectiveFilters,
  filterAndSortCatalog,
  hasConditionMix,
  NO_FILTERS,
  parseCatalogParams,
  piecesLabel,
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
import { useCartPrices } from "./use-cart-prices";
import { useStoreFavorites } from "./store-favorites";
import { pdpPrimaryButton, pdpSecondaryButton } from "./pdp-field";
import { trackStoreEvent } from "./store-analytics";
import { StoreBanners } from "./store-banners";
import type { StoreBannerView } from "@/lib/store-banners-shared";

const ALL = "__todas";
type Pick<T extends string> = T | typeof ALL;
// En la fila de chips van colecciones y categorías: el prefijo las separa.
const COLLECTION = "coleccion:";
const CATEGORY = "categoria:";

// Cuadrícula de la tienda con búsqueda, colecciones, categorías (las de
// Productos) y sus subcategorías, favoritos, filtros (talla, condición y
// tamaño de perro solo donde aplican) y orden (en el navegador: el catálogo
// de Pet Shop es chico). El estado se refleja en la URL para que "volver"
// desde el detalle lo conserve.
export function StoreCatalog({
  products,
  collections = [],
  loyalty = null,
  banners = [],
  bannerSeconds = 5,
}: {
  products: StoreProduct[];
  collections?: StoreCollection[];
  // Carrusel de Diseño de tienda; con banners vigentes reemplaza al encabezado.
  banners?: StoreBannerView[];
  bannerSeconds?: number;
  // Franja de lealtad bajo el buscador (sin sesión y con texto configurado).
  loyalty?: LoyaltyStripData | null;
}) {
  // De la URL real (no de props del servidor): al volver con "atrás" Next
  // reusa la página en caché, pero la URL sí trae los filtros.
  const searchParams = useSearchParams();
  const categories = useMemo(() => availableCategories(products), [products]);
  const [initial] = useState<CatalogState>(() => {
    const state = parseCatalogParams(Object.fromEntries(searchParams));
    return { ...state, filters: { ...state.filters, category: resolveCategory(state.filters.category, categories) } };
  });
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

  // Una categoría elegida en el menú del encabezado estando ya en la
  // tienda llega por la URL sin volver a montar la página.
  const urlCategory = resolveCategory(searchParams.get("categoria")?.slice(0, 80) || null, categories);
  useEffect(() => {
    setFilters((f) => (f.category === urlCategory ? f : { ...f, category: urlCategory, subcategory: null, collection: null }));
  }, [urlCategory]);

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

  const qs = catalogQueryString({ query, sort, filters: applied });
  useEffect(() => {
    if (qs !== window.location.search) {
      window.history.replaceState(window.history.state, "", `${window.location.pathname}${qs}`);
    }
  }, [qs]);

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

  const heading = category ? { title: subcategory ?? category, parent: subcategory ? category : null } : null;

  return (
    <div className="flex flex-col gap-4">
      {banners.length > 0 ? (
        <>
          {!heading && <h1 className="sr-only">Tienda en línea · Todo para consentir a tu peludo</h1>}
          <StoreBanners banners={banners} seconds={bannerSeconds} />
          {heading && <h1 className="text-2xl font-semibold tracking-[-0.3px]">{heading.title}</h1>}
        </>
      ) : (
      /* Banner: con una colección destacada (y sin otra elegida), la promociona. */
      <StoreHero
        cats={hasCatCategory(categories)}
        heading={heading}
        promo={
          featuredCollection && !activeCollection && !heading
            ? {
                title: featuredCollection.bannerTitle ?? `Colección ${featuredCollection.name}`,
                text: featuredCollection.bannerText,
                cta: featuredCollection.bannerCta ?? "Ver colección",
                onClick: () => chooseRow(COLLECTION + featuredCollection.slug),
              }
            : null
        }
      />
      )}
      {/* Fija arriba al bajar por el catálogo. */}
      <div className="sticky top-0 z-20 -mx-5 -my-2 bg-pdp-bg px-5 py-2">
        <div className="relative">
          <label htmlFor="buscar-tienda" className="sr-only">
            Buscar productos
          </label>
          <Search
            className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-pdp-text-2"
            strokeWidth={2}
            aria-hidden="true"
          />
          <input
            id="buscar-tienda"
            type="search"
            placeholder="Busca juguetes, ropa, accesorios…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="h-12 w-full rounded-pdp-btn border border-pdp-border bg-pdp-surface pl-12 pr-4 text-base text-pdp-ink placeholder:text-pdp-text-2 focus:border-pdp-ink focus:outline-none"
          />
        </div>
      </div>
      <LoyaltyStrip data={loyalty} />
      {flashProducts.length > 0 && !anyFilter && (
        <section aria-labelledby="ofertas-relampago" className="flex flex-col gap-2" data-testid="ofertas-relampago">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <h2 id="ofertas-relampago" className="text-lg font-semibold">
              Ofertas relámpago
            </h2>
            {new Set(flashProducts.map((p) => p.flash!.endsAt)).size === 1 && (
              <FlashCountdown endsAt={flashProducts[0].flash!.endsAt} className="text-sm font-semibold" />
            )}
          </div>
          <ul className="-mx-5 flex snap-x gap-3.5 overflow-x-auto px-5 pb-1 [&>li]:w-[min(46%,220px)] [&>li]:flex-shrink-0 [&>li]:snap-start">
            {flashProducts.map((p) => (
              <ProductCard key={p.id} product={p} onAdded={setAnnounce} onFavorite={setAnnounce} />
            ))}
          </ul>
        </section>
      )}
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
            "inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-medium",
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
            "inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-medium text-pdp-ink",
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

      <p className="text-sm text-pdp-text-2" aria-live="polite">
        {countText}
        {sort !== DEFAULT_SORT ? ` · ${sortLabel}` : ""}
      </p>
      {visible.length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-10 text-center text-sm text-pdp-text-2">
          <p>
            {filters.onlyFavorites && favoriteIds.length === 0
              ? "Aún no tienes favoritos. Toca el corazón de un producto para guardarlo aquí."
              : hiddenSoldOut > 0
                ? "Lo que buscas está agotado por ahora."
                : "No encontramos productos con esa búsqueda o filtros."}
          </p>
          {hiddenSoldOut > 0 && (
            <button type="button" className={cn(pdpSecondaryButton, "h-11 text-sm")} onClick={() => update({ onlyAvailable: false })}>
              Ver también los agotados
            </button>
          )}
          {anyFilter && (
            <button
              type="button"
              className={cn(pdpSecondaryButton, "h-11 gap-2 text-sm")}
              onClick={() => {
                setQuery("");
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
        <ul className="grid grid-cols-2 gap-x-3.5 gap-y-5 md:grid-cols-3 min-[1100px]:grid-cols-4">
          {visible.map((p, i) => (
            <Fragment key={p.id}>
              <ProductCard product={p} eager={i < 4} onAdded={setAnnounce} onFavorite={setAnnounce} />
              {/* Quiz "¿Qué le compro?" (lib/store-quiz.ts): a lo ancho después de
                  la primera fila (o al final si hay menos), para no empujar los
                  productos fuera de la primera pantalla; no mientras se busca o filtra. */}
              {!anyFilter && i === Math.min(visible.length, QUIZ_AFTER) - 1 && <QuizCard />}
            </Fragment>
          ))}
        </ul>
      )}
      <p className="sr-only" role="status">
        {announce}
      </p>
      <CartBar />
    </div>
  );
}

// Productos antes de la tarjeta del quiz: dos filas en celular, una en pantallas anchas.
const QUIZ_AFTER = 4;

function QuizCard() {
  return (
    <li className="col-span-full">
      <Link
        href="/tienda/quiz"
        className="flex min-h-14 items-center gap-3 rounded-pdp-card border border-pdp-border bg-pdp-surface px-4 py-3 text-sm hover:border-pdp-ink/60"
        data-testid="quiz-link"
      >
        <Sparkles className="h-5 w-5 flex-shrink-0 text-pdp-honey" strokeWidth={2} aria-hidden="true" />
        <span className="flex flex-col">
          <span className="font-semibold">¿No sabes qué elegir?</span>
          <span className="text-pdp-text-2">Contesta unas preguntas y te recomendamos productos para tu mascota.</span>
        </span>
      </Link>
    </li>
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

// Barra fija del celular con lo que hay en el carrito.
function CartBar() {
  const { lines, prices } = useCartPrices();
  const count = lines.reduce((sum, l) => sum + l.quantity, 0);
  if (count === 0) return null;
  const total = cartTotal(lines, prices);
  return (
    <div className="sticky bottom-4 z-10 mt-2 md:hidden">
      <Link
        href="/tienda/carrito"
        data-testid="barra-carrito"
        className="flex h-[60px] items-center justify-between gap-3 rounded-[20px] bg-pdp-ink pl-5 pr-2 text-pdp-surface"
      >
        <span className="text-base font-semibold">Ver carrito · {piecesLabel(count)}</span>
        {total > 0 && (
          <span className="rounded-full bg-pdp-honey px-4 py-2 text-base font-bold tabular-nums text-pdp-ink">{formatCurrency(total)}</span>
        )}
      </Link>
    </div>
  );
}
