"use client";

import Link from "next/link";
import { ShoppingBag } from "lucide-react";
import { cn, formatCurrency } from "@/lib/utils";
import { cartTotal, piecesLabel } from "@/lib/store-look";
import { useCartPrices } from "./use-cart-prices";

// Píldora del carrito (encabezado verde): total en miel + bolsa en círculo
// negro con el número de piezas. Vacío: solo la bolsa, en círculo miel.
export function CartPill() {
  const { lines, prices } = useCartPrices();
  const count = lines.reduce((sum, l) => sum + l.quantity, 0);
  const total = cartTotal(lines, prices);
  const label = count > 0 ? `Carrito: ${piecesLabel(count)}${total > 0 ? `, ${formatCurrency(total)}` : ""}` : "Carrito vacío";

  return (
    <Link
      href="/tienda/carrito"
      aria-label={label}
      data-testid="pildora-carrito"
      className={
        count > 0
          ? "inline-flex h-11 items-center gap-2 rounded-full bg-pdp-honey py-1 pl-4 pr-1 text-pdp-ink"
          : "inline-flex h-11 items-center rounded-full"
      }
    >
      {count > 0 && total > 0 && <span className="text-sm font-semibold tabular-nums">{formatCurrency(total)}</span>}
      <span className={cn(
          "relative inline-flex h-9 w-9 items-center justify-center rounded-full",
          count > 0 ? "bg-pdp-ink text-pdp-surface" : "bg-pdp-honey text-pdp-ink"
        )}>
        <ShoppingBag className="h-[18px] w-[18px]" strokeWidth={2} aria-hidden="true" />
        {count > 0 && (
          <span className="absolute -right-1 -top-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-pdp-caramel px-1 text-[11px] font-semibold leading-none text-pdp-ink">
            {count}
          </span>
        )}
      </span>
    </Link>
  );
}
