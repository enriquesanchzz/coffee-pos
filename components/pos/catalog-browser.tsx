"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import type { BusinessUnit } from "@prisma/client";
import type { CatalogCategory, CatalogProduct } from "@/lib/catalog";
import { BUSINESS_UNIT_LABELS } from "@/lib/business-unit";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { groupPosCategories, sortByTopSellers } from "@/lib/pos-catalog";
import { normalizeSearch, searchFilter, sortByRelevance } from "@/lib/search";
import { useCartStore } from "./cart-store";
import { ProductCard } from "./product-card";

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary";

// Fila de categorías: una sola línea que se recorre de lado en celular y
// tablet (los productos no pierden espacio); en computadora, sin gesto de
// deslizar, baja de renglón.
const CHIP_ROW = "flex gap-2 overflow-x-auto xl:flex-wrap";

function Chip({
  active,
  label,
  ariaLabel,
  onClick,
}: {
  active: boolean;
  label: string;
  ariaLabel?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      aria-label={ariaLabel}
      onClick={(e) => {
        onClick();
        // A medio ver en la orilla de la fila: se termina de mostrar.
        e.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest" });
      }}
      className={cn(
        "h-11 flex-shrink-0 whitespace-nowrap rounded-full border px-4 text-base font-medium transition-colors motion-reduce:transition-none",
        FOCUS,
        active
          ? "border-primary bg-primary text-primary-foreground focus-visible:ring-primary-foreground"
          : "border-border bg-card text-foreground hover:bg-muted"
      )}
    >
      {label}
    </button>
  );
}

// Catálogo del POS: buscador, Cafetería / Pet Shop, categorías (y sus
// subcategorías en una segunda fila) y la rejilla de productos. Productos,
// Compras e Inventario usan otro navegador
// (components/catalog/category-drilldown.tsx).
export function CatalogBrowser({
  catalog,
  topSellerIds = [],
  onSelectProduct,
  query,
  onQueryChange,
  notice,
  actions,
}: {
  catalog: CatalogCategory[];
  // Ids de producto de más a menos vendido (lib/catalog.ts
  // getTopSellerProductIds): ordenan la vista "Todo".
  topSellerIds?: string[];
  onSelectProduct: (product: CatalogProduct) => void;
  // El POS lo controla para limpiar el buscador tras escanear.
  query: string;
  onQueryChange: (q: string) => void;
  // Aviso de caja abierta, junto al buscador.
  notice?: React.ReactNode;
  // Botones de caja, junto a Cafetería / Pet Shop.
  actions?: React.ReactNode;
}) {
  // Negocio de la categoría. El selector solo aparece si hay de los dos.
  const units = useMemo(
    () => (["CAFE", "PET_SHOP"] as const).filter((u) => catalog.some((c) => c.businessUnit === u)),
    [catalog]
  );
  const [unit, setUnit] = useState<BusinessUnit>(units[0] ?? "CAFE");
  // null = "Todo".
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [subcategoryId, setSubcategoryId] = useState<string | null>(null);

  const categories = useMemo(
    () => groupPosCategories(units.length > 1 ? catalog.filter((c) => c.businessUnit === unit) : catalog),
    [catalog, units, unit]
  );
  const category = categories.find((c) => c.id === categoryId) ?? null;
  const subcategory = category?.children.find((c) => c.id === subcategoryId) ?? null;

  const lines = useCartStore((s) => s.lines);
  const inCartByVariant = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of lines) map.set(l.productVariantId, (map.get(l.productVariantId) ?? 0) + l.quantity);
    return map;
  }, [lines]);

  const trimmedQuery = query.trim();
  const products = useMemo(() => {
    if (trimmedQuery) return searchCatalog(catalog, trimmedQuery);
    if (subcategory) return subcategory.products;
    if (category) return category.products;
    return sortByTopSellers(categories.flatMap((c) => c.products), topSellerIds);
  }, [trimmedQuery, catalog, category, subcategory, categories, topSellerIds]);

  function show(nextCategoryId: string | null, nextSubcategoryId: string | null = null) {
    setCategoryId(nextCategoryId);
    setSubcategoryId(nextSubcategoryId);
    // Elegir una categoría sale de la búsqueda.
    if (query) onQueryChange("");
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-shrink-0 flex-col gap-2.5 px-3 pb-2 pt-3 lg:px-5">
        <div className="flex flex-wrap items-center gap-2" data-testid="fila-buscador">
          <div className="relative min-w-0 flex-1 basis-72">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-foreground"
            />
            <Input
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              placeholder="Busca o escanea un producto"
              aria-label="Buscar en todo el menú"
              // El POS escucha aquí el lector de código de barras
              // (components/pos/use-barcode-scanner.ts).
              data-scan-target="catalog"
              onKeyDown={(e) => {
                if (e.key === "Enter" && trimmedQuery) {
                  // Enter con un solo resultado lo toma, como tocar su tarjeta.
                  e.preventDefault();
                  if (products.length !== 1) return;
                  onQueryChange("");
                  onSelectProduct(products[0]);
                } else if (e.key === "Escape" && query) {
                  // Esc limpia la búsqueda antes de cerrar cualquier otra cosa.
                  e.preventDefault();
                  e.stopPropagation();
                  onQueryChange("");
                }
              }}
              className="h-12 rounded-2xl bg-card pl-9 pr-1 text-base"
            />
          </div>
          {notice}
        </div>

        <nav aria-label="Categorías" className="flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {units.length > 1 && (
              <div
                role="group"
                aria-label="Negocio"
                className="grid min-w-0 flex-1 basis-[11.5rem] grid-cols-2 gap-1 rounded-2xl bg-secondary p-1"
              >
                {units.map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={unit === value}
                    onClick={() => {
                      setUnit(value);
                      show(null);
                    }}
                    className={cn(
                      "h-11 rounded-xl text-base font-semibold transition-colors motion-reduce:transition-none",
                      FOCUS,
                      unit === value
                        ? "bg-card text-foreground shadow-sm"
                        : "text-secondary-foreground hover:bg-card/50"
                    )}
                  >
                    {BUSINESS_UNIT_LABELS[value]}
                  </button>
                ))}
              </div>
            )}
            {actions && <div className="ml-auto flex flex-shrink-0 items-center gap-1">{actions}</div>}
          </div>
          {categories.length > 0 && (
            <div data-testid="categorias-nav" className={CHIP_ROW}>
              <Chip label="Todo" active={!trimmedQuery && !category} onClick={() => show(null)} />
              {categories.map((c) => (
                <Chip
                  key={c.id}
                  label={c.name}
                  active={!trimmedQuery && category?.id === c.id}
                  onClick={() => show(c.id)}
                />
              ))}
            </div>
          )}
          {category && category.children.length > 0 && !trimmedQuery && (
            <div role="group" aria-label={`Subcategorías de ${category.name}`} className={CHIP_ROW}>
              <Chip
                label="Todo"
                ariaLabel={`Todo en ${category.name}`}
                active={!subcategory}
                onClick={() => show(category.id)}
              />
              {category.children.map((c) => (
                <Chip
                  key={c.id}
                  label={c.name}
                  active={subcategory?.id === c.id}
                  onClick={() => show(category.id, c.id)}
                />
              ))}
            </div>
          )}
        </nav>
      </div>

      <div
        // Al cambiar de vista la rejilla empieza desde arriba.
        key={trimmedQuery ? "busqueda" : `${unit}:${categoryId}:${subcategoryId}`}
        className="min-h-0 flex-1 overflow-y-auto px-3 pb-4 pt-1 lg:px-5"
      >
        {products.length === 0 ? (
          <p className="py-12 text-center text-base text-muted-foreground">
            {catalog.length === 0
              ? "No hay productos activos y habilitados para esta sucursal todavía."
              : trimmedQuery
                ? `Sin resultados para "${trimmedQuery}".`
                : "Sin productos en esta categoría."}
          </p>
        ) : (
          <div className="grid auto-rows-min grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-3">
            {products.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                inCart={product.variants.reduce((n, v) => n + (inCartByVariant.get(v.id) ?? 0), 0)}
                onSelectProduct={onSelectProduct}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// En todo el catálogo (Cafetería y Pet Shop), sin acentos y también por
// categoría/subcategoría ("cafe frio"), variante y sabor ("fresa" encuentra
// Malteada y Soda Italiana). Perdona ortografía e inglés (lib/search.ts).
// Primero el nombre exacto, luego los que empiezan con el texto (H7).
function searchCatalog(catalog: CatalogCategory[], q: string): CatalogProduct[] {
  const entries = catalog.flatMap((c) => c.products.map((p) => ({ p, c })));
  return sortByRelevance(
    q,
    searchFilter(q, entries, ({ p, c }) => [p.name, c.name, c.parentName, ...productSearchExtras(p)]).map((e) => e.p),
    (p) => p.name
  );
}

// Nombres de variantes y opciones de los modificadores de sabor, sin
// repetir. Solo los grupos "Sabor": con todas las opciones, "almendra"
// sacaría cada bebida que ofrece leche de almendra.
function productSearchExtras(product: CatalogProduct): string[] {
  const extras = new Set<string>();
  for (const v of product.variants) {
    extras.add(v.name);
    for (const g of v.modifierGroups) {
      if (!normalizeSearch(g.name).includes("sabor")) continue;
      for (const o of g.options) extras.add(o.name);
    }
  }
  return [...extras];
}
