"use client";

import { useMemo, useState } from "react";
import { Coffee, Flame, PawPrint } from "lucide-react";
import type { BusinessUnit } from "@prisma/client";
import type { CatalogCategory, CatalogProduct } from "@/lib/catalog";
import { BUSINESS_UNIT_LABELS } from "@/lib/business-unit";
import { cn, formatCurrency } from "@/lib/utils";
import { CategoryDrilldown, type DrilldownCategory } from "@/components/catalog/category-drilldown";
import { ProductCard } from "./product-card";
import { normalizeSearch, searchFilter, sortByRelevance } from "@/lib/search";

function productGrid(products: CatalogProduct[], onSelectProduct: (p: CatalogProduct) => void, emptyText: string) {
  if (products.length === 0) {
    return <p className="text-sm text-muted-foreground">{emptyText}</p>;
  }
  return (
    <div className="grid auto-rows-min grid-cols-[repeat(auto-fill,minmax(8.5rem,10rem))] gap-3 pr-1 sm:gap-4">
      {products.map((product) => (
        <ProductCard key={product.id} product={product} onSelectProduct={onSelectProduct} />
      ))}
    </div>
  );
}

// "Más vendidos": fila de accesos rápidos arriba del catálogo (un toque
// abre el mismo diálogo que la tarjeta).
function TopSellersRow({
  products,
  onSelectProduct,
}: {
  products: CatalogProduct[];
  onSelectProduct: (p: CatalogProduct) => void;
}) {
  if (products.length === 0) return null;
  return (
    <section aria-labelledby="mas-vendidos-titulo" data-testid="mas-vendidos">
      <h2 id="mas-vendidos-titulo" className="mb-1.5 flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        <Flame aria-hidden="true" className="h-3.5 w-3.5" />
        Más vendidos
      </h2>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {products.map((product) => {
          const minPrice = Math.min(...product.variants.map((v) => v.price));
          return (
            <button
              key={product.id}
              type="button"
              onClick={() => onSelectProduct(product)}
              className={cn(
                "flex min-h-11 flex-shrink-0 flex-col items-start rounded-xl border border-border bg-card px-3 py-1.5 text-left transition-colors hover:bg-muted",
                product.outOfStock && "opacity-60"
              )}
            >
              <span className="whitespace-nowrap text-sm font-medium">{product.name}</span>
              <span className="text-xs text-muted-foreground">{formatCurrency(minPrice)}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

export function CatalogBrowser({
  catalog,
  topSellerIds = [],
  onSelectProduct,
  query: controlledQuery,
  onQueryChange,
}: {
  catalog: CatalogCategory[];
  // Ids de producto de más a menos vendido (lib/catalog.ts getTopSellerProductIds).
  topSellerIds?: string[];
  onSelectProduct: (product: CatalogProduct) => void;
  // Opcional: el POS lo controla para limpiar el buscador tras escanear.
  query?: string;
  onQueryChange?: (q: string) => void;
}) {
  const [localQuery, setLocalQuery] = useState("");
  const query = controlledQuery ?? localQuery;
  const setQuery = onQueryChange ?? setLocalQuery;
  // Cafetería / Pet Shop por separado (negocio de la categoría), igual
  // que en Productos. Solo aparece si hay productos de los dos.
  const units = useMemo(
    () => (["CAFE", "PET_SHOP"] as const).filter((u) => catalog.some((c) => c.businessUnit === u)),
    [catalog]
  );
  const [unit, setUnit] = useState<BusinessUnit>(units[0] ?? "CAFE");
  const unitCatalog = units.length > 1 ? catalog.filter((c) => c.businessUnit === unit) : catalog;

  const topSellers = useMemo(() => {
    const byId = new Map(unitCatalog.flatMap((c) => c.products.map((p) => [p.id, p] as const)));
    return topSellerIds.flatMap((id) => {
      const product = byId.get(id);
      return product && product.variants.length > 0 ? [product] : [];
    });
  }, [unitCatalog, topSellerIds]);

  if (catalog.length === 0) {
    return (
      <p className="p-6 text-sm text-muted-foreground">
        No hay productos activos y habilitados para esta sucursal todavía.
      </p>
    );
  }

  // En todo el catálogo (Cafetería y Pet Shop), sin acentos y también por
  // categoría/subcategoría ("cafe frio"), variante y sabor ("fresa" encuentra
  // Malteada y Soda Italiana). Perdona ortografía e inglés (lib/search.ts).
  // Primero el nombre exacto, luego los que empiezan con el texto (H7).
  function searchResults(q: string) {
    const entries = catalog.flatMap((c) => c.products.map((p) => ({ p, c })));
    return sortByRelevance(
      q,
      searchFilter(q, entries, ({ p, c }) => [p.name, c.name, c.parentName, ...productSearchExtras(p)]).map((e) => e.p),
      (p) => p.name
    );
  }

  const drilldownCategories: DrilldownCategory[] = unitCatalog.map((c) => ({
    id: c.id,
    name: c.name,
    icon: c.icon,
    parentId: c.parentId,
    parentName: c.parentName,
  }));

  return (
    <CategoryDrilldown
      // Al cambiar de negocio se vuelve a su primera categoría.
      key={unit}
      navHeader={
        units.length > 1 ? (
          <div role="group" aria-label="Negocio" className="flex gap-1 sm:flex-col">
            {units.map((value) => {
              const Icon = value === "CAFE" ? Coffee : PawPrint;
              const active = unit === value;
              return (
                <button
                  key={value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setUnit(value)}
                  className={cn(
                    "flex min-h-11 flex-shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border-2 px-3 py-2 text-left text-sm font-semibold transition-colors",
                    active ? "border-primary bg-primary/10 text-foreground" : "border-transparent text-muted-foreground hover:bg-muted"
                  )}
                >
                  <Icon className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
                  {BUSINESS_UNIT_LABELS[value]}
                </button>
              );
            })}
          </div>
        ) : undefined
      }
      topRow={<TopSellersRow products={topSellers} onSelectProduct={onSelectProduct} />}
      categories={drilldownCategories}
      query={query}
      onQueryChange={setQuery}
      renderLeaf={(categoryId) => {
        const category = catalog.find((c) => c.id === categoryId);
        return productGrid(category?.products ?? [], onSelectProduct, "Sin productos en esta categoría.");
      }}
      renderSearchResults={(q) => productGrid(searchResults(q), onSelectProduct, `Sin resultados para "${q}".`)}
      onSearchSubmit={(q) => {
        // Enter con un solo resultado lo toma, como tocar su tarjeta.
        const results = searchResults(q);
        if (results.length !== 1) return;
        setQuery("");
        onSelectProduct(results[0]);
      }}
    />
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
