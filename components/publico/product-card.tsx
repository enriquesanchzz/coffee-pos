"use client";

import Link from "next/link";
import { PawPrint, Plus } from "lucide-react";
import type { StoreProduct } from "@/lib/online-store";
import { cn, formatCurrency } from "@/lib/utils";
import { categoryBadge, isSecondHand, quickAddVariant, tintClass } from "@/lib/store-look";
import { useStoreCart } from "./store-cart";
import { PillBadge } from "./pill-badge";
import { FavoriteButton } from "./favorite-button";

// Tarjeta del catálogo: la foto (sin filtros, sobre blanco) dentro de un
// marco con un tinte de la marca, etiqueta de categoría, corazón de
// favoritos, "+" para agregar (solo con una presentación) y nombre y precio.
// La foto y el nombre llevan al detalle; el corazón y el "+" no.
export function ProductCard({
  product,
  index,
  onAdded,
  onFavorite,
  eager = false,
}: {
  product: StoreProduct;
  index: number;
  onAdded?: (name: string) => void;
  onFavorite?: (message: string) => void;
  // Primeras tarjetas (arriba del pliegue): sin carga diferida.
  eager?: boolean;
}) {
  const href = `/tienda/producto/${product.id}`;
  const quick = quickAddVariant(product);
  const inCart = useStoreCart((s) => (quick ? s.lines.find((l) => l.variantId === quick.id)?.quantity ?? 0 : 0));
  const add = useStoreCart((s) => s.add);
  const soldOut = product.variants.every((v) => v.available <= 0);
  const prices = product.variants.map((v) => v.price);
  const min = Math.min(...prices);
  const canAddMore = !!quick && inCart < quick.available;

  return (
    <li className="flex flex-col" data-testid="tarjeta-producto">
      <div className="relative">
        <Link
          href={href}
          tabIndex={-1}
          aria-hidden="true"
          className={cn(
            "block h-[176px] overflow-hidden rounded-pdp-card p-2 md:aspect-[1/1.05] md:h-auto",
            tintClass(index)
          )}
        >
          <span className="flex h-full w-full items-center justify-center overflow-hidden rounded-[16px] bg-pdp-surface">
            {product.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={product.imageUrl}
                alt=""
                width={320}
                height={336}
                loading={eager ? "eager" : "lazy"}
                className="h-full w-full object-contain px-3 pb-3 pt-9"
              />
            ) : (
              <PawPrint className="h-10 w-10 text-pdp-text-2" strokeWidth={2} aria-hidden="true" />
            )}
          </span>
        </Link>
        <PillBadge tone={isSecondHand(product.category) ? "caramel" : "surface"} className="pointer-events-none absolute left-3.5 top-3.5 max-w-[calc(100%-68px)] truncate">
          {categoryBadge(product.category)}
        </PillBadge>
        <FavoriteButton productId={product.id} productName={product.name} onToggled={onFavorite} className="absolute right-1 top-1" />
        {soldOut ? (
          <PillBadge tone="ink" className="pointer-events-none absolute bottom-3.5 right-3.5">
            Agotado
          </PillBadge>
        ) : quick ? (
          <button
            type="button"
            disabled={!canAddMore}
            onClick={() => {
              add(quick.id, 1);
              onAdded?.(product.name);
            }}
            aria-label={
              inCart > 0
                ? canAddMore
                  ? `Agregar otro ${product.name} (llevas ${inCart})`
                  : `${product.name}: ya tienes todas en tu carrito (${inCart})`
                : `Agregar ${product.name} al carrito`
            }
            className="absolute bottom-1 right-1 inline-flex h-11 w-11 items-center justify-center rounded-full disabled:cursor-not-allowed"
          >
            <span
              className={cn(
                "inline-flex h-9 w-9 items-center justify-center rounded-full",
                inCart > 0 ? "bg-pdp-honey text-sm font-semibold text-pdp-ink" : "bg-pdp-ink text-pdp-surface"
              )}
            >
              {inCart > 0 ? inCart : <Plus className="h-[18px] w-[18px]" strokeWidth={2} aria-hidden="true" />}
            </span>
          </button>
        ) : null}
      </div>
      <Link href={href} className="mt-2.5 block rounded-lg">
        <p className="line-clamp-3 text-[15px] font-medium leading-[19px] text-pdp-ink">{product.name}</p>
      </Link>
      <p className="mt-1 text-[17px] font-bold tabular-nums text-pdp-ink">
        {prices.length > 1 && Math.max(...prices) !== min ? <span className="text-sm font-medium text-pdp-text-2">Desde </span> : null}
        {formatCurrency(min)}
      </p>
    </li>
  );
}
