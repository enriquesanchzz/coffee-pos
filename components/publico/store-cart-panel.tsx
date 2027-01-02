"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { Check, X } from "lucide-react";
import { create } from "zustand";
import { cartShipping, type CartDelivery } from "@/lib/delivery-zones-shared";
import { cn, formatStorePrice } from "@/lib/utils";
import { CartEmpty, CartLines, cartPrimaryButton, ShippingBar, UndoRemove } from "./cart-parts";
import { CartSuggestion } from "./complement-row";
import { PointsStrip, PointsTotal, setStorePoints, useCartPoints, type CartPoints } from "./points-strip";
import { PdpAlert } from "./pdp-field";
import { useCartItems } from "./use-cart-items";

export const CART_HREF = "/tienda/carrito";
// El mismo carrito, ya en los datos del pedido (store-checkout.tsx).
// Sigue por pasos: entrega, datos y pago.
export const ORDER_HREF = "/tienda/carrito?pedir=1";
export const ORDER_STEP_HREF = { entrega: ORDER_HREF, datos: "/tienda/carrito?pedir=datos", pago: "/tienda/carrito?pedir=pago" } as const;

export type AddedProduct = { name: string; imageUrl: string | null };

type PanelState = {
  open: boolean;
  added: AddedProduct | null;
  // Computadora: cajón "Tu carrito". Celular: hoja "Agregado".
  wide: boolean;
  trigger: HTMLElement | null;
};
const closed: PanelState = { open: false, added: null, wide: false, trigger: null };
const useCartPanel = create<PanelState>()(() => closed);

const isWide = () => window.matchMedia("(min-width: 768px)").matches;

export function openCartPanel(added: AddedProduct, trigger: HTMLElement) {
  useCartPanel.setState({ open: true, added, wide: isWide(), trigger });
}

// Para los enlaces al carrito: en computadora abren el cajón (si hay algo y
// no se está ya en el carrito); en celular, la página.
export function useCartLink(count: number) {
  const pathname = usePathname();
  return (e: React.MouseEvent<HTMLElement>) => {
    if (count === 0 || pathname.startsWith(CART_HREF) || !isWide()) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    useCartPanel.setState({ open: true, added: null, wide: true, trigger: e.currentTarget });
  };
}

// Va una vez en el marco de la tienda (store-shell.tsx).
export function CartPanel({ delivery }: { delivery: CartDelivery }) {
  const open = useCartPanel((s) => s.open);
  // Al cambiar de página no se queda abierto.
  useEffect(() => () => useCartPanel.setState(closed), []);
  return open ? <Panel delivery={delivery} /> : null;
}

// <dialog> nativo: atrapa el foco, cierra con Escape y lo regresa al botón
// que lo abrió.
function Panel({ delivery }: { delivery: CartDelivery }) {
  const { added, wide, trigger } = useCartPanel();
  const ref = useRef<HTMLDialogElement>(null);
  const cart = useCartItems(true);
  const { items, loaded, error, subtotal, suggestion, overStock } = cart;
  const shipping = cartShipping(subtotal, delivery);
  const ready = loaded && items.length > 0;
  const points = useCartPoints(items, ready);
  const total = formatStorePrice(Math.round((subtotal - points.discount + shipping.fee) * 100) / 100);
  const close = () => ref.current?.close();

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const closeButton = (
    <button
      type="button"
      onClick={close}
      aria-label="Cerrar"
      className="inline-flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-full bg-pdp-surface"
    >
      <X className="h-6 w-6" strokeWidth={2} aria-hidden="true" />
    </button>
  );
  const status = error ? (
    <p role="alert" className="text-lg">
      No pudimos cargar tu carrito. Revisa tu conexión.
    </p>
  ) : !loaded ? (
    <p className="py-6 text-lg text-pdp-text-2">Cargando tu carrito…</p>
  ) : null;

  return (
    <dialog
      ref={ref}
      aria-label={wide ? "Tu carrito" : "Agregado a tu carrito"}
      onClose={() => {
        useCartPanel.setState(closed);
        trigger?.focus();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
      className={cn(
        "pdp-hoja fixed m-0 max-w-none bg-pdp-bg p-0 text-pdp-ink",
        wide
          ? "inset-y-0 left-auto right-0 h-dvh max-h-none w-[min(460px,100vw)]"
          : "inset-x-0 bottom-0 top-auto max-h-[92dvh] w-full overflow-y-auto rounded-t-[30px]"
      )}
    >
      {wide ? (
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between gap-3 px-6 pb-3 pt-5">
            <h2 className="text-[30px] font-bold leading-9 tracking-[-0.5px]">Tu carrito</h2>
            {closeButton}
          </div>
          <p role="status" className="sr-only">
            {added && `${added.name}: agregado a tu carrito.`}
          </p>
          <div className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-6 pb-5 pt-1">
            <UndoRemove />
            {status}
            {loaded && cart.lines.length === 0 && (
              <CartEmpty heading="h2">
                <button type="button" onClick={close} className={cn(cartPrimaryButton, "w-auto px-10")}>
                  Seguir viendo
                </button>
              </CartEmpty>
            )}
            {ready && (
              <>
                <ShippingBar subtotal={subtotal} delivery={delivery} />
                <CartLines items={items} onNavigate={close} />
                <PointsStrip points={points} loginHref="/cuenta/entrar?volver=carrito" onToggle={setStorePoints} />
                <PointsError points={points} />
              </>
            )}
            <CartSuggestion product={ready ? suggestion : null} onNavigate={close} />
          </div>
          {ready && (
            <div className="flex flex-col gap-3 px-6 pb-6 pt-3">
              <CartTotal label={shipping.label} total={points.pending ? "…" : total} points={points.discount} />
              {/* Con piezas de más no se puede pedir: arriba dice cuál bajar. */}
              {overStock ? (
                <button type="button" disabled className={cn(cartPrimaryButton, "opacity-40")}>
                  Pedir
                </button>
              ) : (
                <Link href={ORDER_HREF} onClick={close} className={cartPrimaryButton}>
                  Pedir
                </Link>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-3.5 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-5">
          <div className="flex items-start gap-4">
            <span className="relative inline-flex h-[84px] w-[84px] flex-shrink-0 items-center justify-center rounded-[22px] bg-pdp-surface">
              {added?.imageUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={added.imageUrl} alt="" className="h-full w-full object-contain p-2" />
              )}
              <span className="pdp-palomita absolute -bottom-2 -right-2 inline-flex h-9 w-9 items-center justify-center rounded-full bg-pdp-honey">
                <Check className="h-5 w-5" strokeWidth={3} aria-hidden="true" />
              </span>
            </span>
            <div className="min-w-0 flex-1 pt-1">
              <p className="text-[27px] font-bold leading-[30px] tracking-[-0.5px]">¡Ya casi es suyo!</p>
              <p className="mt-1 line-clamp-2 break-words text-[17px] leading-[22px]">{added?.name}</p>
            </div>
            {closeButton}
          </div>
          {status}
          {ready && <ShippingBar subtotal={subtotal} delivery={delivery} />}
          <CartSuggestion product={ready ? suggestion : null} onNavigate={close} />
          <Link href={overStock ? CART_HREF : ORDER_HREF} onClick={close} className={cartPrimaryButton}>
            {ready && !points.pending ? `Pedir · ${total}` : "Pedir"}
          </Link>
          <button type="button" onClick={close} className="min-h-12 text-[19px] font-semibold underline underline-offset-4">
            Seguir viendo
          </button>
        </div>
      )}
    </dialog>
  );
}

// Los puntos se apagaron solos (no por la compra mínima, que ya lo dice la franja).
export function PointsError({ points }: { points: CartPoints }) {
  return points.error ? <PdpAlert tone="warning">{points.error}</PdpAlert> : null;
}

export function CartTotal({
  label,
  total,
  points = 0,
  coupon = 0,
}: {
  label: string;
  total: string;
  // Lo que pagan los puntos o el cupón, ya restado del total.
  points?: number;
  coupon?: number;
}) {
  const off = points || coupon;
  return (
    <div className="flex flex-col gap-0.5">
      {off > 0 && (
        <p className="flex items-baseline justify-between gap-3 text-[17px] text-pdp-ok" data-testid="carrito-descuento">
          <span>{points > 0 ? "Tus puntos" : "Tu cupón"}</span>
          <b className="tabular-nums">−{formatStorePrice(off)}</b>
        </p>
      )}
      <p className="flex items-baseline justify-between gap-3" data-testid="carrito-total">
        <span className="text-lg">{label}</span>
        <PointsTotal className="text-[28px] leading-8">{total}</PointsTotal>
      </p>
    </div>
  );
}
