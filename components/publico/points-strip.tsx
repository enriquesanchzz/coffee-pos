"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ChevronRight } from "lucide-react";
import { create } from "zustand";
import type { PointsOffer } from "@/lib/online-store";
import { cn, formatStorePrice } from "@/lib/utils";
import { DISCOUNT_UNAVAILABLE, readDiscountReply } from "./discount-reply";
import type { CartItem } from "./use-cart-items";

// Usar puntos en la tienda (rediseño, fase 17): la franja del carrito, el
// cajón y "Pedir". Cuántos se usan y por cuánto lo dice siempre el servidor
// (POST /api/tienda/cupon con points: true); al pedir lo vuelve a calcular.
//
// Lo elegido vive en memoria: pasa del carrito a "Pedir" y empieza apagado.
// `taps` cuenta los toques, para que el total solo salte al usarlos.
export const useStorePoints = create<{ on: boolean; taps: number }>()(() => ({ on: false, taps: 0 }));

export function setStorePoints(on: boolean) {
  useStorePoints.setState((s) => (s.on === on ? s : { on, taps: s.taps + 1 }));
}

type Offer = { state: "listo"; points: number; amount: number; left: number } | PointsOffer;
type Quote = { key: string; offer: Offer | null; error: string | null };

async function quotePoints(key: string, items: { variantId: string; quantity: number }[]): Promise<Quote> {
  try {
    const res = await fetch("/api/tienda/cupon", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ points: true, items }),
    });
    const data = await readDiscountReply<
      | { ok: true; points: number; discount: number; available: number }
      | { ok: false; error?: string; offer?: PointsOffer | null }
    >(res);
    if (!data) return { key, offer: null, error: DISCOUNT_UNAVAILABLE };
    if (data.ok) {
      return { key, offer: { state: "listo", points: data.points, amount: data.discount, left: data.available - data.points }, error: null };
    }
    return { key, offer: data.offer ?? null, error: data.error ?? "No se pudieron usar tus puntos." };
  } catch {
    return { key, offer: null, error: "No hay conexión y no pudimos calcular tus puntos." };
  }
}

export type CartPoints = {
  on: boolean;
  // Lo último que dijo el servidor (null: no hay franja).
  offer: Offer | null;
  // Encendidos y aún sin calcular para este carrito: el total está a medias.
  pending: boolean;
  // Lo que pagan ahora; 0 si están apagados.
  discount: number;
  // Se apagaron solos y no fue por la compra mínima.
  error: string | null;
};

// `refresh`: al subir, se vuelve a consultar (el servidor avisó de un cambio).
export function useCartPoints(items: CartItem[], active: boolean, refresh = 0): CartPoints {
  const on = useStorePoints((s) => s.on);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(items);
  latest.current = items;
  const cart = items
    .map(({ line, variant }) => `${variant.id}:${line.quantity}:${variant.price}`)
    .sort()
    .join(",");
  const key = `${cart}|${refresh}`;
  const known = quote !== null;

  useEffect(() => {
    if (!active || !cart) return;
    let cancelled = false;
    const timer = setTimeout(
      async () => {
        const next = await quotePoints(
          key,
          latest.current.map((i) => ({ variantId: i.variant.id, quantity: i.line.quantity }))
        );
        if (cancelled) return;
        setQuote(next);
        const stopped = next.offer?.state !== "listo" && useStorePoints.getState().on;
        setError(stopped && next.offer === null ? next.error : null);
        if (stopped) setStorePoints(false);
      },
      known ? 250 : 0
    );
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `known` solo decide la espera
  }, [active, cart, key]);

  const offer = cart ? (quote?.offer ?? null) : null;
  const fresh = quote?.key === key;
  return {
    on,
    offer,
    pending: on && !fresh,
    discount: on && fresh && offer?.state === "listo" ? offer.amount : 0,
    error,
  };
}

const STRIP = "flex w-full items-center gap-3 rounded-[22px] bg-pdp-honey text-left text-pdp-ink";
const count = (n: number) => n.toLocaleString("es-MX");

export function PointsStrip({
  points: { on, offer },
  loginHref,
  onToggle,
}: {
  points: CartPoints;
  loginHref: string;
  onToggle: (on: boolean) => void;
}) {
  if (!offer) return null;
  if (offer.state === "entrar") {
    return (
      <Link data-testid="franja-puntos" href={loginHref} className={cn(STRIP, "min-h-[60px] justify-between px-[18px] py-2 text-lg font-bold")}>
        Entra y usa tus puntos
        <ChevronRight className="h-5 w-5 flex-shrink-0" strokeWidth={2} aria-hidden="true" />
      </Link>
    );
  }
  if (offer.state === "minimo") {
    return (
      <p data-testid="franja-puntos" role="status" className="rounded-[18px] bg-pdp-tint-2 px-[18px] py-3 text-base">
        Usa tus puntos desde {formatStorePrice(offer.minPurchase)}
      </p>
    );
  }
  const { points, amount, left } = offer;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      data-testid="franja-puntos"
      onClick={() => onToggle(!on)}
      className={cn(STRIP, "min-h-[72px] py-3 pl-[18px] pr-4")}
    >
      <span className="min-w-0 flex-1 text-base leading-[21px]">
        <strong className="block text-[19px] leading-[23px]">
          {on ? `Usas ${count(points)} ${points === 1 ? "punto" : "puntos"}` : "Usa tus puntos"}
        </strong>{" "}
        {on ? `${left === 1 ? "Te queda" : "Te quedan"} ${count(left)}` : `Tienes ${count(points + left)}`}
      </span>{" "}
      <strong className="whitespace-nowrap text-2xl tabular-nums">
        {on && "−"}
        {formatStorePrice(amount)}
      </strong>
      <span aria-hidden="true" className={cn("h-8 w-14 flex-shrink-0 rounded-full p-1", on ? "bg-pdp-ink" : "bg-pdp-text-2")}>
        <span
          className={cn(
            "block h-6 w-6 rounded-full bg-pdp-surface transition-transform duration-[400ms] ease-[cubic-bezier(.2,.9,.25,1.3)] motion-reduce:transition-none",
            on && "translate-x-6"
          )}
        />
      </span>
    </button>
  );
}

// Un total que da un salto al encender o apagar los puntos.
export function PointsTotal({ className, children }: { className?: string; children: React.ReactNode }) {
  const taps = useStorePoints((s) => s.taps);
  const first = useRef(taps);
  return (
    <b key={taps} className={cn("inline-block tabular-nums", taps !== first.current && "pdp-salta", className)}>
      {children}
    </b>
  );
}
