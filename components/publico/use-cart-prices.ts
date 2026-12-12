"use client";

import { useEffect, useState } from "react";
import { useStoreCart } from "./store-cart";

// Precios actuales de lo que hay en el carrito, para el total de la píldora
// del encabezado. Usa el mismo GET /api/tienda/carrito que el carrito (solo
// lectura). Se guardan por sesión de página para no repetir la consulta al
// navegar; el carrito vuelve a consultar al abrirse.
const known = new Map<string, number>();

export function useCartPrices() {
  const lines = useStoreCart((s) => s.lines);
  const [prices, setPrices] = useState<Map<string, number>>(() => new Map(known));
  const missing = lines.map((l) => l.variantId).filter((id) => !known.has(id)).sort().join(",");

  useEffect(() => {
    if (!missing) return;
    let cancelled = false;
    fetch(`/api/tienda/carrito?ids=${encodeURIComponent(missing)}`)
      .then((r) => r.json())
      .then((data: { variants: { id: string; price: number }[] }) => {
        for (const v of data.variants) known.set(v.id, v.price);
        if (!cancelled) setPrices(new Map(known));
      })
      .catch(() => {
        // Sin red: la píldora muestra solo la bolsa y el número.
      });
    return () => {
      cancelled = true;
    };
  }, [missing]);

  return { lines, prices };
}

