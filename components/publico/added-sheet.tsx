"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { Check, X } from "lucide-react";
import { cartTotal } from "@/lib/store-look";
import { formatStorePrice } from "@/lib/utils";
import { useCartPrices } from "./use-cart-prices";

export type AddedProduct = { name: string; imageUrl: string | null };

// "Agregado": hoja desde abajo en el celular y cajón a la derecha en
// computadora. <dialog> nativo: atrapa el foco, cierra con Escape y lo
// regresa al botón que la abrió.
export function AddedSheet({ product, onClose }: { product: AddedProduct | null; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const { lines, prices } = useCartPrices();
  const total = cartTotal(lines, prices);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || !product || dialog.open) return;
    dialog.showModal();
  }, [product]);

  if (!product) return null;
  const close = () => ref.current?.close();
  const button = "flex min-h-[58px] items-center justify-center rounded-[18px] px-5 text-[19px] font-bold";

  return (
    <dialog
      ref={ref}
      aria-label="Agregado a tu carrito"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
      className="pdp-hoja fixed inset-x-0 bottom-0 top-auto m-0 max-h-[90dvh] w-full max-w-none overflow-y-auto rounded-t-[30px] bg-pdp-bg p-0 text-pdp-ink md:inset-y-0 md:left-auto md:right-0 md:h-full md:max-h-none md:w-[420px] md:rounded-none"
    >
      <div className="flex flex-col gap-4 px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4">
        <button
          type="button"
          onClick={close}
          aria-label="Cerrar"
          className="-mr-2 inline-flex h-12 w-12 items-center justify-center self-end rounded-full"
        >
          <X className="h-6 w-6" strokeWidth={2} aria-hidden="true" />
        </button>
        <div className="-mt-10 flex items-center gap-4">
          <span className="relative inline-flex h-24 w-24 flex-shrink-0 items-center justify-center rounded-3xl bg-pdp-surface">
            {product.imageUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={product.imageUrl} alt="" className="h-full w-full object-contain p-2" />
            )}
            <span className="pdp-palomita absolute -bottom-2 -right-2 inline-flex h-10 w-10 items-center justify-center rounded-full bg-pdp-ink text-pdp-surface">
              <Check className="h-6 w-6" strokeWidth={3} aria-hidden="true" />
            </span>
          </span>
          <div className="min-w-0 pr-8">
            <p className="text-[28px] font-bold leading-8 tracking-[-0.5px]">¡Ya casi es suyo!</p>
            <p className="mt-1 line-clamp-2 break-words text-[17px] leading-[22px]">{product.name}</p>
          </div>
        </div>
        <Link href="/tienda/carrito" className={`${button} bg-pdp-ink text-pdp-surface`}>
          {total > 0 ? `Pedir · ${formatStorePrice(total)}` : "Pedir"}
        </Link>
        <button type="button" onClick={close} className={`${button} -mt-2 border-2 border-pdp-ink`}>
          Seguir viendo
        </button>
      </div>
    </dialog>
  );
}
