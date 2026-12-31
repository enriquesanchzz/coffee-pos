"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { PawPrint, Truck } from "lucide-react";
import { freeDeliveryProgress, type CartDelivery } from "@/lib/delivery-zones-shared";
import { onlyLeftLabel } from "@/lib/store-text";
import { tintClass } from "@/lib/store-look";
import { cn, formatStorePrice } from "@/lib/utils";
import { QuantityStepper } from "./quantity-stepper";
import { MAX_LINE_QUANTITY, useStoreCart } from "./store-cart";
import type { CartItem } from "./use-cart-items";

// Partes del carrito que comparten la página, el cajón de computadora y la
// hoja "Agregado" del celular.

export const cartPrimaryButton =
  "flex min-h-[66px] w-full items-center justify-center rounded-[20px] bg-pdp-ink px-6 text-[21px] font-bold text-pdp-surface active:scale-[.98]";

export const hasVariantName = (name: string) => !/^[úu]nic[oa]$/i.test(name.trim());

// "Envío $35. Con $210 más, es gratis". Sin envío gratis configurado, nada.
export function ShippingBar({ subtotal, delivery }: { subtotal: number; delivery: CartDelivery }) {
  const progress = freeDeliveryProgress(subtotal, delivery);
  if (!progress) return null;
  return (
    <div className="rounded-pdp-card bg-pdp-surface px-[18px] py-3.5" data-testid="barra-envio">
      <p className="flex items-center gap-2.5 text-lg font-semibold leading-6" role="status">
        <Truck className="h-6 w-6 flex-shrink-0" strokeWidth={2} aria-hidden="true" />
        <span className="min-w-0">{progress.text}</span>
      </p>
      <div className="mt-2.5 h-3 overflow-hidden rounded-full bg-pdp-tint-4" aria-hidden="true">
        <div
          className={cn("pdp-llena h-full w-full origin-left rounded-full", progress.done ? "bg-pdp-ok" : "bg-pdp-honey")}
          style={{ transform: `scaleX(${progress.fraction})` }}
        />
      </div>
    </div>
  );
}

export function CartLines({ items, onNavigate }: { items: CartItem[]; onNavigate?: () => void }) {
  const setQuantity = useStoreCart((s) => s.setQuantity);
  const removeWithUndo = useStoreCart((s) => s.removeWithUndo);
  return (
    <ul aria-label="Productos en tu carrito" className="flex flex-col gap-3.5">
      {items.map(({ line, variant }) => {
        const take = () => removeWithUndo(variant.id, variant.productName);
        // Pieza única o ya agotada: solo se puede quitar. Si el carrito trae
        // de más, el selector deja bajarla.
        const onlyRemove = variant.available === 0 || (variant.available === 1 && line.quantity === 1);
        return (
          <li
            key={variant.id}
            id={`carrito-${variant.id}`}
            tabIndex={-1}
            className="flex gap-3.5 rounded-pdp-card bg-pdp-surface p-2.5"
          >
            <span
              className={cn(
                "relative flex h-[92px] w-[92px] flex-shrink-0 items-center justify-center overflow-hidden rounded-[18px]",
                tintClass(variant.tint)
              )}
            >
              {variant.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={variant.imageUrl} alt="" width={92} height={92} className="h-full w-full object-contain p-1.5 mix-blend-multiply" />
              ) : (
                <PawPrint className="h-8 w-8 text-pdp-text-2" strokeWidth={2} aria-hidden="true" />
              )}
            </span>
            <div className="flex min-w-0 flex-1 flex-col py-0.5">
              <Link
                href={`/tienda/producto/${variant.productId}`}
                onClick={onNavigate}
                className="line-clamp-2 break-words text-[17px] font-medium leading-[21px] underline-offset-2 hover:underline"
              >
                {variant.productName}
              </Link>
              {hasVariantName(variant.variantName) && <p className="text-base text-pdp-text-2">{variant.variantName}</p>}
              {variant.available === 1 && <p className="text-base font-medium">Pieza única</p>}
              {variant.flash && variant.listPrice !== undefined && (
                <p className="text-base font-semibold" data-testid="carrito-oferta">
                  Oferta relámpago −{variant.flash.percent}%
                  {variant.flash.remaining !== null && line.quantity > variant.flash.remaining
                    ? ` · solo quedan ${variant.flash.remaining} en oferta`
                    : ""}
                </p>
              )}
              <div className="mt-auto flex flex-wrap items-center justify-between gap-x-2">
                <p className="text-[21px] font-bold tabular-nums leading-7">
                  {variant.listPrice !== undefined && (
                    <>
                      <s className="mr-1.5 text-base font-medium text-pdp-text-2">
                        <span className="sr-only">Antes </span>
                        {formatStorePrice(variant.listPrice * line.quantity)}
                      </s>
                      <span className="sr-only">Ahora </span>
                    </>
                  )}
                  {formatStorePrice(variant.price * line.quantity)}
                </p>
                {onlyRemove ? (
                  <button
                    type="button"
                    aria-label={`Quitar ${variant.productName}`}
                    onClick={take}
                    className="inline-flex min-h-11 items-center px-2 text-[17px] font-semibold underline underline-offset-4"
                  >
                    Quitar
                  </button>
                ) : (
                  <QuantityStepper
                    itemName={variant.productName}
                    value={line.quantity}
                    canIncrement={line.quantity < Math.min(variant.available, MAX_LINE_QUANTITY)}
                    onDecrement={() => (line.quantity > 1 ? setQuantity(variant.id, line.quantity - 1) : take())}
                    onIncrement={() => setQuantity(variant.id, line.quantity + 1)}
                  />
                )}
              </div>
              {line.quantity > variant.available && (
                <p className="text-base font-semibold text-pdp-error">
                  {variant.available === 0 ? "Se agotó: quítalo para continuar." : onlyLeftLabel(variant.available)}
                </p>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

// "Quitaste X · Deshacer". El foco pasa aquí porque el botón que se tocó ya
// no existe; al deshacer, regresa al producto.
export function UndoRemove() {
  const removed = useStoreCart((s) => s.removed);
  const undoRemove = useStoreCart((s) => s.undoRemove);
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (removed) ref.current?.focus();
  }, [removed]);
  // Al salir del carrito ya no se ofrece.
  useEffect(() => () => useStoreCart.getState().forgetRemoved(), []);
  return (
    <div role="status" className={removed ? undefined : "-mt-3.5"}>
      {removed && (
        <div className="flex items-center justify-between gap-3 rounded-[18px] bg-pdp-ink py-1 pl-[18px] pr-2 text-[17px] text-pdp-surface">
          <span className="min-w-0 truncate">Quitaste {removed.name}</span>
          <button
            ref={ref}
            type="button"
            onClick={() => {
              const id = removed.line.variantId;
              undoRemove();
              requestAnimationFrame(() => document.getElementById(`carrito-${id}`)?.focus());
            }}
            className="inline-flex min-h-11 flex-shrink-0 items-center rounded-xl px-3 font-bold underline underline-offset-4 focus-visible:!outline-pdp-honey"
          >
            Deshacer
          </button>
        </div>
      )}
    </div>
  );
}

export function CartEmpty({ heading: Heading = "h1", children }: { heading?: "h1" | "h2"; children: React.ReactNode }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-5 py-14 text-center">
      <PawPrint className="h-[120px] w-[120px] -rotate-12 fill-pdp-honey text-pdp-honey" strokeWidth={1} aria-hidden="true" />
      <Heading className="text-balance text-[34px] font-bold leading-9 tracking-[-0.6px]">Tu carrito tiene hambre</Heading>
      {children}
    </div>
  );
}
