"use client";

import Link from "next/link";
import { ShoppingBag } from "lucide-react";
import { cn, formatStorePrice } from "@/lib/utils";
import { cartTotal, piecesLabel } from "@/lib/store-look";
import { useCartFlyCount } from "./cart-fly";
import { CART_HREF, useCartLink } from "./store-cart-panel";
import { useCartPrices } from "./use-cart-prices";

// Carrito de la barra de arriba: "Carrito" o, con productos, su total y
// cuántas piezas. En computadora abre el cajón del carrito.
export function CartPill({ className }: { className?: string }) {
  const { lines, prices } = useCartPrices();
  const flown = useCartFlyCount();
  const count = lines.reduce((sum, l) => sum + l.quantity, 0);
  const total = cartTotal(lines, prices);
  const openCart = useCartLink(count);
  const price = total > 0 ? formatStorePrice(total) : null;

  return (
    <Link
      key={flown}
      href={CART_HREF}
      onClick={openCart}
      aria-label={count > 0 ? `Carrito: ${piecesLabel(count)}${price ? `, ${price}` : ""}` : "Carrito vacío"}
      data-testid="pildora-carrito"
      className={cn(
        "relative inline-flex h-12 flex-shrink-0 items-center gap-2 rounded-full bg-pdp-ink px-5 text-[17px] font-semibold tabular-nums text-pdp-surface",
        flown > 0 && "pdp-brinca",
        className
      )}
    >
      <ShoppingBag className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
      {price ?? "Carrito"}
      {count > 0 && (
        <span className="absolute -right-1 -top-1 h-[22px] min-w-[22px] rounded-full bg-pdp-error px-1.5 text-center text-sm font-bold leading-[22px]">
          {count}
        </span>
      )}
    </Link>
  );
}
