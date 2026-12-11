"use client";

import { useState } from "react";
import type { CatalogCategory, CatalogProduct } from "@/lib/catalog";
import { CategoryDrilldown, type DrilldownCategory } from "@/components/catalog/category-drilldown";
import { ProductCard } from "./product-card";
import { matchesSearch, sortByRelevance } from "@/lib/search";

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

export function CatalogBrowser({
  catalog,
  onSelectProduct,
  query: controlledQuery,
  onQueryChange,
}: {
  catalog: CatalogCategory[];
  onSelectProduct: (product: CatalogProduct) => void;
  // Opcional: el POS lo controla para limpiar el buscador tras escanear.
  query?: string;
  onQueryChange?: (q: string) => void;
}) {
  const [localQuery, setLocalQuery] = useState("");
  const query = controlledQuery ?? localQuery;
  const setQuery = onQueryChange ?? setLocalQuery;

  if (catalog.length === 0) {
    return (
      <p className="p-6 text-sm text-muted-foreground">
        No hay productos activos y habilitados para esta sucursal todavía.
      </p>
    );
  }

  const drilldownCategories: DrilldownCategory[] = catalog.map((c) => ({
    id: c.id,
    name: c.name,
    icon: c.icon,
    parentId: c.parentId,
    parentName: c.parentName,
  }));

  return (
    <CategoryDrilldown
      categories={drilldownCategories}
      query={query}
      onQueryChange={setQuery}
      renderLeaf={(categoryId) => {
        const category = catalog.find((c) => c.id === categoryId);
        return productGrid(category?.products ?? [], onSelectProduct, "Sin productos en esta categoría.");
      }}
      renderSearchResults={(q) => {
        // Sin acentos y también por categoría/subcategoría ("cafe frio").
        // Primero el nombre exacto, luego los que empiezan con el texto (H7).
        const results = sortByRelevance(
          q,
          catalog.flatMap((c) => c.products.filter((p) => matchesSearch(q, p.name, c.name, c.parentName))),
          (p) => p.name
        );
        return productGrid(results, onSelectProduct, `Sin resultados para "${q}".`);
      }}
    />
  );
}
