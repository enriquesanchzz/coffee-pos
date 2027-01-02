"use client";

import { useEffect, useState } from "react";
import type { StoreProduct } from "@/lib/online-store";
import { cartTotal } from "@/lib/store-look";
import { useStoreCart, type StoreCartLine } from "./store-cart";
import { rememberPrices } from "./use-cart-prices";

// Lo que regresa GET /api/tienda/carrito por cada variante.
export type VariantInfo = {
  id: string;
  productId: string;
  productName: string;
  variantName: string;
  imageUrl: string | null;
  // Sin fondo (lib/photo-cutouts.ts); null = la foto completa.
  cutoutUrl?: string | null;
  tint: number;
  price: number;
  // Oferta relámpago vigente: precio normal y % (lib/flash-offers.ts).
  listPrice?: number;
  flash?: { percent: number; remaining: number | null };
  available: number;
};

export type CartItem = { line: StoreCartLine; variant: VariantInfo };

// Productos del carrito con precio y existencia de este momento, para la
// página del carrito, el cajón y la hoja "Agregado". `active`: ya se puede
// consultar. `refresh`: al subir, se vuelve a consultar.
export function useCartItems(active: boolean, refresh = 0) {
  const lines = useStoreCart((s) => s.lines);
  const [info, setInfo] = useState<Map<string, VariantInfo> | null>(null);
  const [error, setError] = useState(false);
  // Productos que ya no se venden en línea: se quitan del carrito y se avisa.
  const [removedCount, setRemovedCount] = useState(0);
  const [complements, setComplements] = useState<StoreProduct[]>([]);
  const idsKey = lines.map((l) => l.variantId).sort().join(",");

  useEffect(() => {
    if (!active) return;
    if (!idsKey) {
      setInfo((known) => known ?? new Map());
      setComplements([]);
      return;
    }
    let cancelled = false;
    fetch(`/api/tienda/carrito?ids=${encodeURIComponent(idsKey)}&sugerencias=1`)
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status));
        return r.json();
      })
      .then((data: { variants: VariantInfo[]; complements?: StoreProduct[] }) => {
        if (cancelled) return;
        const found = new Set(data.variants.map((v) => v.id));
        const gone = idsKey.split(",").filter((id) => !found.has(id));
        if (gone.length) {
          setRemovedCount((n) => n + gone.length);
          gone.forEach((id) => useStoreCart.getState().remove(id));
        }
        rememberPrices(data.variants);
        setComplements(data.complements ?? []);
        // Se conserva lo que ya se sabía: así "Deshacer" responde al momento.
        setInfo((known) => new Map([...(known ?? []), ...data.variants.map((v) => [v.id, v] as const)]));
        setError(false);
      })
      .catch(() => !cancelled && setError(true));
    return () => {
      cancelled = true;
    };
  }, [active, idsKey, refresh]);

  const items = lines.flatMap<CartItem>((line) => {
    const variant = info?.get(line.variantId);
    return variant ? [{ line, variant }] : [];
  });
  return {
    lines,
    items,
    loaded: info !== null,
    error,
    removedCount,
    suggestion: complements.find((p) => !p.variants.some((v) => lines.some((l) => l.variantId === v.id))) ?? null,
    subtotal: cartTotal(
      items.map((i) => i.line),
      new Map(items.map((i) => [i.variant.id, i.variant.price]))
    ),
    pieces: items.reduce((sum, i) => sum + i.line.quantity, 0),
    overStock: items.some((i) => i.line.quantity > i.variant.available),
  };
}
