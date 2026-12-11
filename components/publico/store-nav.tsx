"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ShoppingBag } from "lucide-react";
import { cn } from "@/lib/utils";
import { useEffect, useState } from "react";
import { useHydrateStoreCart, useStoreCartCount } from "./store-cart";
import { CARD_CODE_KEY } from "./install-card-hint";

// Menú de la tienda (bajo el logo): Tienda · Mi tarjeta · Carrito.
export function StoreNav({ signupEnabled }: { signupEnabled: boolean }) {
  useHydrateStoreCart();
  const count = useStoreCartCount();
  const pathname = usePathname();
  const link = "inline-flex min-h-11 items-center rounded-full px-4 text-sm font-medium";
  // Si en este celular ya se abrió una tarjeta, "Mi tarjeta" va a ella; si
  // no, al registro.
  const [cardCode, setCardCode] = useState<string | null>(null);
  useEffect(() => {
    try {
      const saved = localStorage.getItem(CARD_CODE_KEY);
      if (saved && /^[A-Za-z0-9_-]{1,40}$/.test(saved)) setCardCode(saved);
    } catch {}
  }, []);

  return (
    <nav aria-label="Tienda" className="flex flex-wrap items-center justify-center gap-1">
      <Link
        href="/tienda"
        className={cn(link, pathname === "/tienda" ? "bg-primary text-primary-foreground" : "hover:bg-muted")}
      >
        Tienda
      </Link>
      {(cardCode || signupEnabled) && (
        <Link href={cardCode ? `/lealtad/${cardCode}` : "/registro"} className={cn(link, "hover:bg-muted")}>
          Mi tarjeta
        </Link>
      )}
      <Link
        href="/tienda/carrito"
        className={cn(link, "gap-2", pathname === "/tienda/carrito" ? "bg-primary text-primary-foreground" : "hover:bg-muted")}
      >
        <ShoppingBag className="h-4 w-4" aria-hidden="true" />
        Carrito
        {count > 0 && (
          <span className="rounded-full bg-foreground px-2 py-0.5 text-xs font-semibold text-background" aria-label={`${count} piezas`}>
            {count}
          </span>
        )}
      </Link>
    </nav>
  );
}
