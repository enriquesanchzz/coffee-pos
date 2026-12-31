"use client";

import { useEffect } from "react";
import { create } from "zustand";
import { useStoreCart } from "./store-cart";

// Precios actuales de lo que hay en el carrito, para el total de la píldora
// del encabezado. Usa el mismo GET /api/tienda/carrito que el carrito (solo
// lectura). Se guardan por sesión de página para no repetir la consulta al
// navegar; al abrir el carrito se consultan otra vez y la píldora los toma.
const useKnownPrices = create<{ prices: Map<string, number> }>()(() => ({ prices: new Map() }));

export function rememberPrices(variants: { id: string; price: number }[]) {
  useKnownPrices.setState((s) => ({ prices: new Map([...s.prices, ...variants.map((v) => [v.id, v.price] as const)]) }));
}

export function useCartPrices() {
  const lines = useStoreCart((s) => s.lines);
  const prices = useKnownPrices((s) => s.prices);
  const missing = lines.map((l) => l.variantId).filter((id) => !prices.has(id)).sort().join(",");

  useEffect(() => {
    if (!missing) return;
    fetch(`/api/tienda/carrito?ids=${encodeURIComponent(missing)}`)
      .then((r) => r.json())
      .then((data: { variants: { id: string; price: number }[] }) => rememberPrices(data.variants))
      .catch(() => {
        // Sin red: la píldora muestra solo la bolsa y el número.
      });
  }, [missing]);

  return { lines, prices };
}
