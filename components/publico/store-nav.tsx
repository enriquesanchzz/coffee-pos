"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { IdCard } from "lucide-react";
import { useHydrateStoreCart } from "./store-cart";
import { useHydrateStoreFavorites } from "./store-favorites";
import { CARD_CODE_KEY } from "./install-card-hint";
import { CartPill } from "./cart-pill";

// Acciones del encabezado de la tienda: "Mi tarjeta" (ícono en el celular,
// texto en escritorio) y la píldora del carrito. Rehidrata el carrito del
// navegador para toda la página.
export function StoreNav({ signupEnabled, storeEnabled = true }: { signupEnabled: boolean; storeEnabled?: boolean }) {
  useHydrateStoreCart();
  useHydrateStoreFavorites();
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
    <nav aria-label="Tienda" className="flex items-center gap-1 sm:gap-3">
      {(cardCode || signupEnabled) && (
        <Link
          href={cardCode ? `/lealtad/${cardCode}` : "/registro"}
          aria-label="Mi tarjeta"
          className="inline-flex h-11 min-w-11 items-center justify-center gap-2 rounded-full px-2 text-sm font-medium text-pdp-ink underline-offset-4 hover:text-pdp-caramel-dark hover:underline sm:px-3"
        >
          <IdCard className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
          <span className="hidden sm:inline">Mi tarjeta</span>
        </Link>
      )}
      {storeEnabled && <CartPill />}
    </nav>
  );
}
