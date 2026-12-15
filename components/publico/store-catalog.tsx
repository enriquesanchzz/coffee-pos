"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useId, useMemo, useState } from "react";
import { Heart, Search, SlidersHorizontal, X } from "lucide-react";
import type { StoreProduct } from "@/lib/online-store";
import { matchesSearch } from "@/lib/search";
import { cn, formatCurrency } from "@/lib/utils";
import {
  activeFilterCount,
  cartTotal,
  catalogQueryString,
  filterAndSortCatalog,
  NO_FILTERS,
  parseCatalogParams,
  piecesLabel,
  SORT_OPTIONS,
  type CatalogFilters,
  type CatalogState,
  type SortValue,
  tintClass,
} from "@/lib/store-look";
import { CategoryChips } from "./category-chips";
import { ProductCard } from "./product-card";
import { useCartPrices } from "./use-cart-prices";
import { useStoreFavorites } from "./store-favorites";
import { pdpPrimaryButton, pdpSecondaryButton } from "./pdp-field";

const ALL = "__todas";

// Cuadrícula de la tienda con búsqueda, categorías, favoritos, filtros y
// orden (en el navegador: el catálogo de Pet Shop es chico). El estado se
// refleja en la URL para que "volver" desde el detalle lo conserve.
export function StoreCatalog({ products }: { products: StoreProduct[] }) {
  // De la URL real (no de props del servidor): al volver con "atrás" Next
  // reusa la página en caché, pero la URL sí trae los filtros.
  const searchParams = useSearchParams();
  const [initial] = useState<CatalogState>(() => parseCatalogParams(Object.fromEntries(searchParams)));
  const [query, setQuery] = useState(initial.query);
  const [sort, setSort] = useState<SortValue>(initial.sort);
  const [filters, setFilters] = useState<CatalogFilters>(initial.filters);
  const [panelOpen, setPanelOpen] = useState(false);
  // Al quitar filtros, los campos de precio se vuelven a montar vacíos.
  const [priceKey, setPriceKey] = useState(0);
  const [announce, setAnnounce] = useState("");
  const favoriteIds = useStoreFavorites((s) => s.ids);
  const favorites = useMemo(() => new Set(favoriteIds), [favoriteIds]);
  const categories = useMemo(() => [...new Set(products.map((p) => p.category))].sort(), [products]);
  // El mismo color que las tarjetas de esa categoría.
  const tintOf = useMemo(() => new Map(products.map((p) => [p.category, p.tint])), [products]);
  const panelId = useId();

  const visible = filterAndSortCatalog(products, filters, sort, favorites, (p) =>
    matchesSearch(query, p.name, p.category, p.description)
  );
  const panelFilters = activeFilterCount({ ...filters, onlyFavorites: false });
  const countText = visible.length === 1 ? "1 producto" : `${visible.length} productos`;

  // Una categoría elegida en el menú del encabezado estando ya en la
  // tienda llega por la URL sin volver a montar la página.
  const urlCategory = searchParams.get("categoria")?.slice(0, 80) || null;
  useEffect(() => {
    setFilters((f) => (f.category === urlCategory ? f : { ...f, category: urlCategory }));
  }, [urlCategory]);

  useEffect(() => {
    const qs = catalogQueryString({ query, sort, filters });
    if (qs !== window.location.search) {
      window.history.replaceState(window.history.state, "", `${window.location.pathname}${qs}`);
    }
  }, [query, sort, filters]);

  const update = (patch: Partial<CatalogFilters>) => setFilters((f) => ({ ...f, ...patch }));
  const resetPanel = () => {
    setFilters((f) => ({ ...NO_FILTERS, category: f.category, onlyFavorites: f.onlyFavorites }));
    setSort("recomendados");
    setPriceKey((k) => k + 1);
  };
  const sortLabel = SORT_OPTIONS.find((o) => o.value === sort)?.label;
  const anyFilter = !!query.trim() || panelFilters > 0 || filters.onlyFavorites || filters.category !== null;

  return (
    <div className="flex flex-col gap-4">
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
      {categories.length > 1 && (
        <CategoryChips
          options={[
            { value: ALL, label: "Todo" },
            ...categories.map((c) => ({ value: c, label: c, tint: tintClass(tintOf.get(c) ?? 0) })),
          ]}
          value={filters.category ?? ALL}
          onChange={(c) => update({ category: c === ALL ? null : c })}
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
            panelFilters > 0 || sort !== "recomendados"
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
        {sort !== "recomendados" ? ` · ${sortLabel}` : ""}
      </p>
      {visible.length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-10 text-center text-sm text-pdp-text-2">
          <p>
            {filters.onlyFavorites && favoriteIds.length === 0
              ? "Aún no tienes favoritos. Toca el corazón de un producto para guardarlo aquí."
              : "No encontramos productos con esa búsqueda o filtros."}
          </p>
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
            <ProductCard
              key={p.id}
              product={p}
              eager={i < 4}
              onAdded={setAnnounce}
              onFavorite={setAnnounce}
            />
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
