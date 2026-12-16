"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { IdCard } from "lucide-react";
import { useHydrateStoreCart } from "./store-cart";
import { useHydrateStoreFavorites } from "./store-favorites";
import { CARD_CODE_KEY } from "./install-card-hint";
import { CartPill } from "./cart-pill";
import { StoreMenu } from "./store-menu";
import { useTrackStoreVisits } from "./back-button";

// Acciones del encabezado de la tienda: "Mi tarjeta" (ícono con "Tarjeta"
// debajo en el celular, texto al lado en escritorio) y la píldora del
// carrito. Rehidrata el carrito del
// navegador para toda la página.
export function StoreNav({
  storeEnabled = true,
  signedIn = false,
  signupEnabled = false,
  categories = [],
  whatsapp = null,
}: {
  storeEnabled?: boolean;
  // Sesión de la cuenta del cliente abierta (lib/customer-account.ts).
  signedIn?: boolean;
  signupEnabled?: boolean;
  categories?: string[];
  whatsapp?: string | null;
}) {
  useHydrateStoreCart();
  useTrackStoreVisits();
  useHydrateStoreFavorites(signedIn);
  // "Mi tarjeta": con sesión, a la cuenta; si en este celular ya se abrió
  // una tarjeta, directo a ella; si no, a entrar (de ahí, al registro).
  const [cardCode, setCardCode] = useState<string | null>(null);
  useEffect(() => {
    try {
      const saved = localStorage.getItem(CARD_CODE_KEY);
      if (saved && /^[A-Za-z0-9_-]{1,40}$/.test(saved)) setCardCode(saved);
    } catch {}
  }, []);

  const cardHref = signedIn ? "/cuenta" : cardCode ? `/lealtad/${cardCode}` : "/cuenta/entrar";

  return (
    <nav aria-label="Tienda" className="flex items-center gap-1 sm:gap-3">
      <Link
        href={cardHref}
        aria-label="Mi tarjeta de puntos"
        className="inline-flex h-11 min-w-11 flex-col items-center justify-center gap-0.5 rounded-full px-1.5 text-pdp-surface underline-offset-4 hover:text-pdp-honey hover:underline sm:flex-row sm:gap-2 sm:px-3 sm:text-sm sm:font-medium"
      >
        <IdCard className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
        <span className="text-[10px] font-medium leading-none sm:hidden">Mi tarjeta</span>
        <span className="hidden sm:inline">Mi tarjeta</span>
      </Link>
      {storeEnabled && <CartPill />}
      <StoreMenu
        storeEnabled={storeEnabled}
        signupEnabled={signupEnabled}
        signedIn={signedIn}
        cardHref={cardHref}
        categories={categories}
        whatsapp={whatsapp}
      />
    </nav>
  );
}
