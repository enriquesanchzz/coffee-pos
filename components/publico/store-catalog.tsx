"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { PawPrint, Search } from "lucide-react";
import type { StoreProduct } from "@/lib/online-store";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { matchesSearch } from "@/lib/search";
import { formatCurrency } from "@/lib/utils";

// Cuadrícula de la tienda con búsqueda y filtro por categoría (en el
// navegador: el catálogo de Pet Shop es chico).
export function StoreCatalog({ products }: { products: StoreProduct[] }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("__todas");
  const categories = useMemo(() => [...new Set(products.map((p) => p.category))].sort(), [products]);
  const visible = products.filter(
    (p) => (category === "__todas" || p.category === category) && (!query.trim() || matchesSearch(query, p.name, p.category, p.description))
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input
          type="search"
          aria-label="Buscar productos"
          placeholder="Buscar…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="h-12 pl-9 text-base"
        />
      </div>
      {categories.length > 1 && (
        <SegmentedControl
          label="Categoría"
          options={[{ value: "__todas", label: "Todo" }, ...categories.map((c) => ({ value: c, label: c }))]}
          value={category}
          onChange={setCategory}
        />
      )}
      {visible.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">No encontramos productos con esa búsqueda.</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {visible.map((p) => {
            const soldOut = p.variants.every((v) => v.available <= 0);
            const prices = p.variants.map((v) => v.price);
            const min = Math.min(...prices);
            return (
              <li key={p.id}>
                <Link
                  href={`/tienda/producto/${p.id}`}
                  className="flex h-full flex-col overflow-hidden rounded-2xl border border-border bg-background transition-shadow hover:shadow-md"
                >
                  <div className="relative aspect-square bg-muted">
                    {p.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.imageUrl} alt={p.name} className="h-full w-full object-cover" loading="lazy" />
                    ) : (
                      <PawPrint className="absolute left-1/2 top-1/2 h-10 w-10 -translate-x-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                    )}
                    {soldOut && (
                      <span className="absolute left-2 top-2 rounded-full bg-foreground px-2 py-0.5 text-xs font-semibold text-background">
                        Agotado
                      </span>
                    )}
                  </div>
                  <div className="flex flex-1 flex-col gap-1 p-3">
                    <p className="text-sm font-medium leading-snug">{p.name}</p>
                    <p className="mt-auto text-sm font-semibold tabular-nums">
                      {prices.length > 1 && Math.max(...prices) !== min ? "Desde " : ""}
                      {formatCurrency(min)}
                    </p>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
