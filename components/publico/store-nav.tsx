"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { CreditCard, Heart, House, Search, ShoppingBag } from "lucide-react";
import { cn } from "@/lib/utils";
import { categoryHref, piecesLabel } from "@/lib/store-look";
import type { StoreCategoryLink } from "@/lib/online-store";
import { useHydrateStoreCart, useStoreCartCount } from "./store-cart";
import { useHydrateStoreFavorites, useStoreFavorites } from "./store-favorites";
import { CARD_CODE_KEY } from "./install-card-hint";
import { CartPill } from "./cart-pill";
import { useCartFlyCount } from "./cart-fly";
import { typeStoreSearch, useStoreSearch } from "./store-search";
import { useTrackStoreVisits } from "./back-button";

const SEARCH_HREF = "/tienda?buscar=1";
const FAVORITES_HREF = "/tienda?favoritos=1";
// Las demás categorías están en el catálogo.
const NAV_CATEGORIES = 5;

// En producto, carrito y pedir manda el botón principal: sin barra de abajo.
function hidesTabs(pathname: string) {
  return pathname.startsWith("/tienda/producto") || pathname.startsWith("/tienda/carrito");
}

const favoritesLabel = (n: number) => (n === 0 ? "Favoritos" : n === 1 ? "Favoritos: 1 producto" : `Favoritos: ${n} productos`);

// Circulito con la cantidad, igual en Favoritos y en Carrito.
function CountBadge({ count, className }: { count: number; className: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "absolute h-[22px] min-w-[22px] rounded-full bg-pdp-error px-1.5 text-center text-sm font-bold leading-[22px] text-pdp-surface",
        className
      )}
    >
      {count}
    </span>
  );
}

// "Mi tarjeta": con sesión, a la cuenta; si en este celular ya se abrió una
// tarjeta, directo a ella; si no, a entrar (de ahí, al registro).
function useCardHref(signedIn: boolean) {
  const [cardCode, setCardCode] = useState<string | null>(null);
  useEffect(() => {
    try {
      const saved = localStorage.getItem(CARD_CODE_KEY);
      if (saved && /^[A-Za-z0-9_-]{1,40}$/.test(saved)) setCardCode(saved);
    } catch {}
  }, []);
  return signedIn ? "/cuenta" : cardCode ? `/lealtad/${cardCode}` : "/cuenta/entrar";
}

// Barra de arriba. En computadora: categorías, búsqueda, favoritos, tarjeta y
// carrito. En celular solo la lupa (y el carrito donde no hay barra de abajo).
// Rehidrata el carrito y los favoritos del navegador para toda la página.
export function StoreNav({
  storeEnabled = true,
  signedIn = false,
  categories = [],
}: {
  storeEnabled?: boolean;
  // Sesión de la cuenta del cliente abierta (lib/customer-account.ts).
  signedIn?: boolean;
  categories?: StoreCategoryLink[];
}) {
  useHydrateStoreCart();
  useTrackStoreVisits();
  useHydrateStoreFavorites(signedIn);
  const cardHref = useCardHref(signedIn);
  const pathname = usePathname();
  const favorites = useStoreFavorites((s) => s.ids.length);
  const round = "inline-flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-full";

  return (
    <nav aria-label="Tienda" className="flex min-w-0 flex-1 items-center justify-end gap-1 md:gap-2">
      {storeEnabled && categories.length > 1 && (
        <ul aria-label="Categorías" className="mr-auto hidden min-w-0 gap-5 overflow-hidden pl-7 pr-4 lg:flex">
          {categories.slice(0, NAV_CATEGORIES).map((c) => (
            <li key={c.name} className="min-w-0">
              <Link
                href={categoryHref(c.name)}
                className="block truncate py-2.5 text-[17px] font-semibold leading-6 underline-offset-4 -outline-offset-2 hover:underline"
              >
                {c.label}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {storeEnabled && <SearchBox />}
      {storeEnabled && (
        <Link href={SEARCH_HREF} aria-label="Buscar" className={cn(round, "bg-pdp-bg md:hidden")}>
          <Search className="h-[22px] w-[22px]" strokeWidth={2} aria-hidden="true" />
        </Link>
      )}
      {storeEnabled && (
        <Link href={FAVORITES_HREF} aria-label={favoritesLabel(favorites)} className={cn(round, "relative hidden md:inline-flex")}>
          <Heart className="h-[22px] w-[22px]" strokeWidth={2} aria-hidden="true" />
          {favorites > 0 && <CountBadge count={favorites} className="right-0 top-0" />}
        </Link>
      )}
      <Link href={cardHref} aria-label="Mi tarjeta de puntos" className={cn(round, storeEnabled && "hidden md:inline-flex")}>
        <CreditCard className="h-[22px] w-[22px]" strokeWidth={2} aria-hidden="true" />
      </Link>
      {storeEnabled && <CartPill className={hidesTabs(pathname) ? undefined : "hidden md:inline-flex"} />}
    </nav>
  );
}

function SearchBox() {
  const router = useRouter();
  const text = useStoreSearch((s) => s.text);
  const input = useRef<HTMLInputElement>(null);
  // Con internet lento se puede escribir antes de que la página esté lista:
  // eso no avisa a React, así que se recoge aquí.
  useEffect(() => {
    const early = input.current?.value;
    if (early && !useStoreSearch.getState().text) typeStoreSearch(early);
  }, []);
  return (
    <form
      role="search"
      action="/tienda"
      className="relative hidden w-[190px] flex-shrink-0 md:block xl:w-[230px]"
      onSubmit={(e) => {
        e.preventDefault();
        if (!useStoreSearch.getState().onType) router.push(`/tienda${text.trim() ? `?${new URLSearchParams({ q: text.trim() })}` : ""}`);
      }}
    >
      <label htmlFor="buscar-tienda" className="sr-only">
        Buscar productos
      </label>
      <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2" strokeWidth={2} aria-hidden="true" />
      <input
        ref={input}
        id="buscar-tienda"
        name="q"
        type="search"
        autoComplete="off"
        placeholder="Buscar"
        value={text}
        onChange={(e) => typeStoreSearch(e.target.value)}
        className="h-12 w-full rounded-full border border-transparent bg-pdp-surface pl-11 pr-4 text-base placeholder:text-pdp-text-2 focus:border-pdp-ink focus:outline-none"
      />
    </form>
  );
}

// Barra de abajo del celular, siempre a la mano.
export function StoreTabBar({ signedIn }: { signedIn: boolean }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const cardHref = useCardHref(signedIn);
  const count = useStoreCartCount();
  const flown = useCartFlyCount();
  const saved = useStoreFavorites((s) => s.ids.length);
  if (hidesTabs(pathname)) return null;

  const store = pathname === "/tienda";
  const favorites = store && params.get("favoritos") === "1";
  const searching = store && !favorites && (params.has("buscar") || params.has("q"));
  const card = pathname.startsWith("/cuenta") || pathname.startsWith("/lealtad");
  const tab =
    "relative flex h-[58px] flex-col items-center justify-center gap-[3px] rounded-2xl text-sm font-medium leading-[17px] -outline-offset-2 aria-[current=page]:bg-pdp-tint-2";
  const icon = { className: "h-6 w-6", strokeWidth: 2, "aria-hidden": true } as const;
  const current = (on: boolean) => (on ? ("page" as const) : undefined);

  return (
    <nav
      aria-label="Principal"
      className="sticky bottom-0 z-30 grid grid-cols-5 gap-0.5 border-t border-pdp-border bg-pdp-surface px-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 md:hidden"
    >
      <Link href="/tienda" aria-current={current(pathname.startsWith("/tienda") && !favorites && !searching)} className={tab}>
        <House {...icon} />
        Tienda
      </Link>
      <Link href={SEARCH_HREF} aria-current={current(searching)} className={tab}>
        <Search {...icon} />
        Buscar
      </Link>
      <Link href={FAVORITES_HREF} aria-label={favoritesLabel(saved)} aria-current={current(favorites)} className={tab}>
        <Heart {...icon} />
        Favoritos
        {saved > 0 && <CountBadge count={saved} className="left-[54%] top-0.5" />}
      </Link>
      <Link href={cardHref} aria-label="Mi tarjeta de puntos" aria-current={current(card)} className={tab}>
        <CreditCard {...icon} />
        Tarjeta
      </Link>
      <Link
        href="/tienda/carrito"
        aria-label={count > 0 ? `Carrito: ${piecesLabel(count)}` : "Carrito vacío"}
        data-testid="barra-carrito"
        className={tab}
      >
        <span key={flown} className={cn("flex flex-col items-center gap-[3px]", flown > 0 && "pdp-brinca")}>
          <ShoppingBag {...icon} />
          Carrito
          {count > 0 && <CountBadge count={count} className="left-[54%] top-0.5" />}
        </span>
      </Link>
    </nav>
  );
}
