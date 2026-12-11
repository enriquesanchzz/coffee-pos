"use client";

import Link from "next/link";
import { useState } from "react";
import { Minus, PawPrint, Plus } from "lucide-react";
import type { StoreProduct } from "@/lib/online-store";
import { Button, buttonVariants } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { cn, formatCurrency } from "@/lib/utils";
import { descriptionBlocks, stockLabel } from "@/lib/store-text";
import { useStoreCart } from "./store-cart";

export function StoreProductView({ product }: { product: StoreProduct }) {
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

  return (
    <div className="grid gap-6 md:grid-cols-2">
      <div className="flex flex-col gap-3">
        <div className="relative aspect-square overflow-hidden rounded-2xl border border-border bg-muted">
          {mainPhoto ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={mainPhoto}
              alt={product.images.length > 1 ? `${product.name}, foto ${photoIndex + 1} de ${product.images.length}` : product.name}
              className="h-full w-full object-cover"
            />
          ) : (
            <PawPrint className="absolute left-1/2 top-1/2 h-16 w-16 -translate-x-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          )}
        </div>
        {product.images.length > 1 && (
          <ul className="flex gap-2 overflow-x-auto pb-1" aria-label="Fotos">
            {product.images.map((url, i) => (
              <li key={url} className="flex-shrink-0">
                <button
                  type="button"
                  aria-label={`Ver foto ${i + 1}`}
                  aria-pressed={i === photoIndex}
                  onClick={() => setPhotoIndex(i)}
                  className={cn(
                    "h-16 w-16 overflow-hidden rounded-lg border-2",
                    i === photoIndex ? "border-primary" : "border-transparent opacity-80 hover:opacity-100"
                  )}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={url} alt="" className="h-full w-full object-cover" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex flex-col gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{product.category}</p>
          <h1 className="text-2xl font-semibold">{product.name}</h1>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{formatCurrency(variant.price)}</p>
        </div>
        {product.description && (
          <div className="flex flex-col gap-2 text-sm leading-relaxed">
            {descriptionBlocks(product.description).map((b, i) => (
              <p key={i}>
                {b.heading && <strong className="font-semibold">{b.heading}: </strong>}
                {b.body}
              </p>
            ))}
          </div>
        )}

        {product.variants.length > 1 && (
          <SegmentedControl
            label="Opción"
            options={product.variants.map((v) => ({
              value: v.id,
              label: v.available > 0 ? v.name : `${v.name} · agotado`,
            }))}
            value={variantId}
            onChange={(id) => {
              setVariantId(id);
              setQuantity(1);
              setAdded(false);
            }}
          />
        )}

        {variant.available <= 0 ? (
          <p className="rounded-xl bg-muted p-3 text-sm">Agotado por ahora. Pregúntanos por WhatsApp cuándo llega.</p>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              {variant.available <= 5 ? stockLabel(variant.available) : "Disponible"}
              {inCart > 0 ? ` · ${inCart} en tu carrito` : ""}
            </p>
            <div className="flex items-center gap-3">
              <div className="flex items-center rounded-xl border border-border" role="group" aria-label="Cantidad">
                <button
                  type="button"
                  aria-label="Menos"
                  className="inline-flex h-12 w-12 items-center justify-center disabled:opacity-40"
                  disabled={quantity <= 1}
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                >
                  <Minus className="h-4 w-4" />
                </button>
                <span className="w-8 text-center tabular-nums" aria-live="polite">
                  {quantity}
                </span>
                <button
                  type="button"
                  aria-label="Más"
                  className="inline-flex h-12 w-12 items-center justify-center disabled:opacity-40"
                  disabled={quantity >= maxMore}
                  onClick={() => setQuantity((q) => Math.min(maxMore, q + 1))}
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
              <Button
                type="button"
                className="h-12 flex-1 text-base"
                disabled={maxMore <= 0}
                onClick={() => {
                  add(variant.id, Math.min(quantity, maxMore));
                  setQuantity(1);
                  setAdded(true);
                }}
              >
                {maxMore <= 0 ? "Ya tienes todas en tu carrito" : "Agregar al carrito"}
              </Button>
            </div>
          </>
        )}

        {added && (
          <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/30 bg-primary/10 p-3 text-sm">
            <span>Agregado a tu carrito.</span>
            <Link href="/tienda/carrito" className={buttonVariants({ size: "sm", className: "h-11" })}>
              Ver carrito
            </Link>
          </div>
        )}
        <Link href="/tienda" className="inline-flex min-h-11 items-center text-sm underline">
          ← Seguir viendo
        </Link>
      </div>
    </div>
  );
}
