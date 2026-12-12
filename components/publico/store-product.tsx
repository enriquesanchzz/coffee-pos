"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ChevronLeft, PawPrint, Store, Truck } from "lucide-react";
import type { StoreProduct } from "@/lib/online-store";
import { cn, formatCurrency } from "@/lib/utils";
import { descriptionBlocks, displayAddress, stockLabel } from "@/lib/store-text";
import { categoryBadge, isSecondHand } from "@/lib/store-look";
import { useStoreCart } from "./store-cart";
import { PillBadge } from "./pill-badge";
import { QuantityStepper } from "./quantity-stepper";

export type StoreProductDelivery = {
  pickupEnabled: boolean;
  deliveryEnabled: boolean;
  storeAddress: string | null;
};

export function StoreProductView({ product, delivery }: { product: StoreProduct; delivery: StoreProductDelivery }) {
  const router = useRouter();
  const firstAvailable = product.variants.find((v) => v.available > 0) ?? product.variants[0];
  const [variantId, setVariantId] = useState(firstAvailable.id);
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState(false);
  const [photoIndex, setPhotoIndex] = useState(0);
  const mainPhoto = product.images[photoIndex] ?? product.images[0] ?? null;
  const add = useStoreCart((s) => s.add);
  const inCart = useStoreCart((s) => s.lines.find((l) => l.variantId === variantId)?.quantity ?? 0);
  const variant = product.variants.find((v) => v.id === variantId) ?? firstAvailable;
  const maxMore = Math.max(0, variant.available - inCart);
  const showVariantChip = product.variants.length === 1 && variant.name.trim().toLowerCase() !== "única";

  function goBack() {
    if (window.history.length > 1) router.back();
    else router.push("/tienda");
  }

  return (
    <div className="-mx-5 grid gap-0 min-[900px]:mx-0 min-[900px]:mt-4 min-[900px]:grid-cols-2 min-[900px]:gap-10">
      {/* Galería */}
      <div className="relative">
        <div className="relative h-[400px] overflow-hidden rounded-b-[40px] bg-pdp-tint-2 min-[900px]:aspect-square min-[900px]:h-auto min-[900px]:rounded-[32px]">
          {mainPhoto ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={mainPhoto}
              alt={product.images.length > 1 ? `${product.name}, foto ${photoIndex + 1} de ${product.images.length}` : product.name}
              width={600}
              height={600}
              className="h-full w-full object-contain p-8 mix-blend-multiply"
            />
          ) : (
            <PawPrint className="absolute left-1/2 top-1/2 h-16 w-16 -translate-x-1/2 -translate-y-1/2 text-pdp-text-2" strokeWidth={2} aria-hidden="true" />
          )}
        </div>
        <button
          type="button"
          onClick={goBack}
          aria-label="Volver"
          className="absolute left-4 top-4 inline-flex h-11 w-11 items-center justify-center rounded-full bg-pdp-surface text-pdp-ink min-[900px]:hidden"
        >
          <ChevronLeft className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
        </button>
        {product.images.length > 1 && (
          <ul className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center" aria-label="Fotos">
            {product.images.map((url, i) => (
              <li key={url}>
                <button
                  type="button"
                  aria-label={`Ver foto ${i + 1}`}
                  aria-pressed={i === photoIndex}
                  onClick={() => setPhotoIndex(i)}
                  className="inline-flex h-11 min-w-6 items-center justify-center px-1"
                >
                  <span
                    className={cn("block h-1.5 rounded-full bg-pdp-ink", i === photoIndex ? "w-[22px]" : "w-1.5 opacity-30")}
                  />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Información */}
      <div className="flex flex-col gap-4 px-5 pb-28 pt-6 min-[900px]:px-0 min-[900px]:pb-0 min-[900px]:pt-2">
        <div className="flex flex-wrap gap-2">
          <PillBadge tone={isSecondHand(product.category) ? "caramel" : "surface"}>{categoryBadge(product.category)}</PillBadge>
          {showVariantChip && <PillBadge>{variant.name}</PillBadge>}
        </div>
        <div>
          <h1 className="text-[26px] font-semibold leading-tight">{product.name}</h1>
          <p className="mt-2 flex flex-wrap items-baseline gap-x-2">
            <span className="text-[28px] font-bold tabular-nums">{formatCurrency(variant.price)}</span>
            <span className="text-sm text-pdp-text-2">MXN · pagas al recibir</span>
          </p>
        </div>
        {product.description && (
          <div className="flex flex-col gap-2 text-[15px] leading-relaxed">
            {descriptionBlocks(product.description).map((b, i) => (
              <p key={i}>
                {b.heading && <strong className="font-semibold">{b.heading}: </strong>}
                {b.body}
              </p>
            ))}
          </div>
        )}

        {product.variants.length > 1 && (
          <div role="group" aria-label="Opción" className="flex flex-wrap gap-2">
            {product.variants.map((v) => {
              const active = v.id === variantId;
              return (
                <button
                  key={v.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setVariantId(v.id);
                    setQuantity(1);
                    setAdded(false);
                  }}
                  className={cn(
                    "inline-flex min-h-11 items-center rounded-full border-2 px-4 text-sm font-medium text-pdp-ink",
                    active ? "border-pdp-ink bg-pdp-honey" : "border-pdp-border bg-pdp-surface hover:border-pdp-ink"
                  )}
                >
                  {v.available > 0 ? v.name : `${v.name} · agotado`}
                </button>
              );
            })}
          </div>
        )}

        {(delivery.pickupEnabled || delivery.deliveryEnabled) && (
          <div className="grid grid-cols-2 gap-3">
            {delivery.pickupEnabled && (
              <div className="flex flex-col gap-1 rounded-[18px] bg-pdp-surface p-3">
                <Store className="h-5 w-5 text-pdp-caramel-dark" strokeWidth={2} aria-hidden="true" />
                <p className="text-sm font-semibold">Recoge en tienda</p>
                {delivery.storeAddress && <p className="text-sm text-pdp-text-2">{displayAddress(delivery.storeAddress)}</p>}
              </div>
            )}
            {delivery.deliveryEnabled && (
              <div className="flex flex-col gap-1 rounded-[18px] bg-pdp-surface p-3">
                <Truck className="h-5 w-5 text-pdp-caramel-dark" strokeWidth={2} aria-hidden="true" />
                <p className="text-sm font-semibold">A domicilio</p>
                <p className="text-sm text-pdp-text-2">Te lo llevamos</p>
              </div>
            )}
          </div>
        )}

        {variant.available <= 0 ? (
          <p className="rounded-[18px] bg-pdp-surface p-4 text-sm">Agotado por ahora. Pregúntanos por WhatsApp cuándo llega.</p>
        ) : (
          <>
            <p className="text-sm text-pdp-text-2">
              {variant.available <= 5 ? stockLabel(variant.available) : "Disponible"}
              {inCart > 0 ? ` · ${inCart} en tu carrito` : ""}
            </p>
            {/* Fila de compra: fija abajo en el celular. */}
            <div className="fixed inset-x-0 bottom-0 z-20 flex items-center gap-3 border-t border-pdp-border bg-pdp-bg px-5 py-3 min-[900px]:static min-[900px]:border-0 min-[900px]:bg-transparent min-[900px]:p-0">
              <QuantityStepper
                value={quantity}
                canDecrement={quantity > 1}
                canIncrement={quantity < maxMore}
                onDecrement={() => setQuantity((q) => Math.max(1, q - 1))}
                onIncrement={() => setQuantity((q) => Math.min(maxMore, q + 1))}
              />
              <button
                type="button"
                className="h-14 flex-1 rounded-full bg-pdp-ink px-5 text-base font-semibold text-pdp-surface disabled:opacity-40"
                disabled={maxMore <= 0}
                onClick={() => {
                  add(variant.id, Math.min(quantity, maxMore));
                  setQuantity(1);
                  setAdded(true);
                }}
              >
                {maxMore <= 0 ? "Ya tienes todas en tu carrito" : "Agregar al carrito"}
              </button>
            </div>
          </>
        )}

        {added && (
          <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-[18px] bg-pdp-honey p-3 text-sm font-medium">
            <span>Agregado a tu carrito.</span>
            <Link href="/tienda/carrito" className="inline-flex h-11 items-center rounded-full bg-pdp-ink px-4 font-semibold text-pdp-surface">
              Ver carrito
            </Link>
          </div>
        )}
        <Link href="/tienda" className="inline-flex min-h-11 items-center text-sm text-pdp-ink underline underline-offset-2 hover:text-pdp-caramel-dark">
          ← Seguir viendo
        </Link>
      </div>
    </div>
  );
}
