"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import type { StoreProduct } from "@/lib/online-store";
import { matchesSearch } from "@/lib/search";
import { formatCurrency } from "@/lib/utils";
import { cartTotal, piecesLabel } from "@/lib/store-look";
import { CategoryChips } from "./category-chips";
import { ProductCard } from "./product-card";
import { useCartPrices } from "./use-cart-prices";

// Cuadrícula de la tienda con búsqueda y filtro por categoría (en el
// navegador: el catálogo de Pet Shop es chico).
export function StoreCatalog({ products }: { products: StoreProduct[] }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("__todas");
  const [announce, setAnnounce] = useState("");
  const categories = useMemo(() => [...new Set(products.map((p) => p.category))].sort(), [products]);
  const visible = products.filter(
    (p) => (category === "__todas" || p.category === category) && (!query.trim() || matchesSearch(query, p.name, p.category, p.description))
  );

  return (
    <div className="flex flex-col gap-4">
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
      {categories.length > 1 && (
        <CategoryChips
          options={[{ value: "__todas", label: "Todo" }, ...categories.map((c) => ({ value: c, label: c }))]}
          value={category}
          onChange={setCategory}
        />
      )}
      <p className="text-sm text-pdp-text-2" aria-live="polite">
        {visible.length === 1 ? "1 producto" : `${visible.length} productos`}
      </p>
      {visible.length === 0 ? (
        <p className="py-10 text-center text-sm text-pdp-text-2">No encontramos productos con esa búsqueda.</p>
      ) : (
        <ul className="grid grid-cols-2 gap-x-3.5 gap-y-5 md:grid-cols-3 min-[1100px]:grid-cols-4">
          {visible.map((p, i) => (
            <ProductCard key={p.id} product={p} index={i} eager={i < 4} onAdded={(name) => setAnnounce(`${name}: agregado a tu carrito.`)} />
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
