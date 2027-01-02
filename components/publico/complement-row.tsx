"use client";

import Link from "next/link";
import { useState } from "react";
import { PawPrint, Plus } from "lucide-react";
import type { StoreProduct, StoreVariant } from "@/lib/online-store";
import { freeDeliveryProgress, type CartDelivery } from "@/lib/delivery-zones-shared";
import { minPrice, quickAddVariant, tintClass } from "@/lib/store-look";
import { cn, formatStorePrice } from "@/lib/utils";
import { ProductPhoto } from "./product-photo";
import { useStoreCart } from "./store-cart";

// Venta complementaria (lib/complements.ts): "Los dos juntos" en el producto
// y una sola sugerencia en el carrito.

function Photo({ product, className }: { product: StoreProduct; className: string }) {
  return (
    <span className={cn("flex items-center justify-center overflow-hidden", className)}>
      {product.imageUrl ? (
        <ProductPhoto url={product.imageUrl} cutout={product.cutouts?.[product.imageUrl]} loading="lazy" pad="p-2" />
      ) : (
        <PawPrint className="h-9 w-9 text-pdp-text-2" strokeWidth={2} aria-hidden="true" />
      )}
    </span>
  );
}

// La suma de los dos precios, sin descuento. "Envío gratis" solo si esa suma
// llega al mínimo de verdad.
export function PairOffer({
  product,
  variant,
  other,
  delivery,
  onAdd,
}: {
  product: StoreProduct;
  variant: StoreVariant;
  other: StoreProduct;
  delivery: CartDelivery;
  onAdd: (other: StoreVariant, trigger: HTMLElement) => void;
}) {
  const otherVariant = quickAddVariant(other);
  if (variant.available <= 0) return null;
  const otherPrice = otherVariant?.price ?? minPrice(other);
  const sum = (Math.round(variant.price * 100) + Math.round(otherPrice * 100)) / 100;
  // Con tallas u opciones se elige en su página: sin suma ni "agregar los dos".
  const free = otherVariant !== null && freeDeliveryProgress(sum, delivery)?.done === true;
  return (
    <section aria-labelledby="los-dos-titulo" data-testid="los-dos" className="flex flex-col gap-3 rounded-[26px] bg-pdp-surface p-[18px]">
      <h2 id="los-dos-titulo" className="text-[21px] font-bold leading-6">
        {free ? "Llévate los dos: envío gratis" : "Se llevan bien"}
      </h2>
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2.5">
        <Photo product={product} className={cn("h-[104px] rounded-[18px]", tintClass(product.tint))} />
        <Plus className="h-6 w-6" strokeWidth={2} aria-hidden="true" />
        <Link href={`/tienda/producto/${other.id}`} aria-label={`Ver ${other.name}`} className="rounded-[18px]">
          <Photo product={other} className={cn("h-[104px] rounded-[18px]", tintClass(other.tint))} />
        </Link>
      </div>
      <p className="break-words text-[17px] leading-[22px]">
        {other.name} ·{" "}
        <b className="tabular-nums">
          {otherVariant ? "" : "desde "}
          {formatStorePrice(otherPrice)}
        </b>
      </p>
      {otherVariant ? (
        <button type="button" onClick={(e) => onAdd(otherVariant, e.currentTarget)} className={PAIR_BUTTON}>
          Agregar los dos · {formatStorePrice(sum)}
        </button>
      ) : (
        <Link href={`/tienda/producto/${other.id}`} className={PAIR_BUTTON}>
          Ver opciones
        </Link>
      )}
    </section>
  );
}

const PAIR_BUTTON =
  "flex min-h-[58px] items-center justify-center rounded-[18px] border-2 border-pdp-ink px-4 text-[19px] font-bold active:scale-[.98]";

// Una sola: al agregarla ya no se ofrece otra.
export function CartSuggestion({ product, onNavigate }: { product: StoreProduct | null; onNavigate?: () => void }) {
  const add = useStoreCart((s) => s.add);
  const [added, setAdded] = useState<string | null>(null);
  const variant = product && quickAddVariant(product);
  return (
    <>
      {!added && product && variant && (
        <section aria-label="También le puede gustar" data-testid="sugerencia-carrito" className="flex items-center gap-3 rounded-pdp-card bg-pdp-tint-2 p-2.5">
          <Photo product={product} className="h-[74px] w-[74px] flex-shrink-0 rounded-[16px] bg-pdp-surface" />
          <p className="min-w-0 flex-1 text-[17px] leading-[21px]">
            <Link
              href={`/tienda/producto/${product.id}`}
              onClick={onNavigate}
              className="line-clamp-2 break-words underline-offset-2 hover:underline"
            >
              {product.name}
            </Link>
            <b className="tabular-nums">{formatStorePrice(variant.price)}</b>
          </p>
          <button
            type="button"
            aria-label={`Agregar ${product.name}`}
            onClick={() => {
              add(variant.id, 1);
              setAdded(product.name);
            }}
            className="inline-flex h-[52px] w-[52px] flex-shrink-0 items-center justify-center rounded-full bg-pdp-ink text-pdp-surface active:scale-95"
          >
            <Plus className="h-6 w-6" strokeWidth={2} aria-hidden="true" />
          </button>
        </section>
      )}
      <p role="status" className="sr-only">
        {added && `${added}: agregado a tu carrito.`}
      </p>
    </>
  );
}
