"use client";

import { useEffect } from "react";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { trackStoreEvent } from "./store-analytics";

// Carrito de la tienda en línea: se guarda en el navegador del cliente (solo
// variante y cantidad; precio y existencias se consultan al abrir el
// carrito, /api/tienda/carrito). Se rehidrata al montar (useHydrateStoreCart)
// para que el HTML del servidor coincida.
export type StoreCartLine = { variantId: string; quantity: number };

// Mismos topes que el servidor (lib/online-store.ts placeOnlineOrder).
export const MAX_LINE_QUANTITY = 50;
const MAX_LINES = 30;

// Lo guardado en el navegador se puede editar a mano: cantidades enteras de
// 1 a 50, sin variantes repetidas (se suman) y máximo 30 productos.
export function sanitizeCartLines(raw: unknown): StoreCartLine[] {
  if (!Array.isArray(raw)) return [];
  const byId = new Map<string, number>();
  for (const item of raw) {
    const id = (item as { variantId?: unknown })?.variantId;
    const qty = Math.floor(Number((item as { quantity?: unknown })?.quantity));
    if (typeof id !== "string" || !/^[A-Za-z0-9_-]{1,40}$/.test(id) || !Number.isFinite(qty) || qty < 1) continue;
    byId.set(id, Math.min(MAX_LINE_QUANTITY, (byId.get(id) ?? 0) + qty));
  }
  return [...byId].slice(0, MAX_LINES).map(([variantId, quantity]) => ({ variantId, quantity }));
}

type StoreCartState = {
  lines: StoreCartLine[];
  add: (variantId: string, quantity: number) => void;
  setQuantity: (variantId: string, quantity: number) => void;
  remove: (variantId: string) => void;
  clear: () => void;
};

export const useStoreCart = create<StoreCartState>()(
  persist(
    (set) => ({
      lines: [],
      add: (variantId, quantity) => {
        trackStoreEvent("AGREGAR_CARRITO", { variantId });
        set((state) => {
          const existing = state.lines.find((l) => l.variantId === variantId);
          if (existing) {
            return {
              lines: state.lines.map((l) =>
                l.variantId === variantId ? { ...l, quantity: Math.min(MAX_LINE_QUANTITY, l.quantity + quantity) } : l
              ),
            };
          }
          return { lines: sanitizeCartLines([...state.lines, { variantId, quantity }]) };
        });
      },
      setQuantity: (variantId, quantity) =>
        set((state) => ({
          lines: state.lines
            .map((l) =>
              l.variantId === variantId ? { ...l, quantity: Math.min(MAX_LINE_QUANTITY, Math.floor(quantity)) } : l
            )
            .filter((l) => l.quantity > 0),
        })),
      remove: (variantId) => set((state) => ({ lines: state.lines.filter((l) => l.variantId !== variantId) })),
      clear: () => set({ lines: [] }),
    }),
    {
      name: "pata-de-perro-carrito",
      storage: createJSONStorage(() => localStorage),
      skipHydration: true,
      merge: (persisted, current) => ({
        ...current,
        lines: sanitizeCartLines((persisted as { lines?: unknown } | undefined)?.lines),
      }),
    }
  )
);

export function useHydrateStoreCart() {
  useEffect(() => {
    try {
      void useStoreCart.persist.rehydrate();
    } catch {
      // Sin almacenamiento (navegación privada): el carrito vive solo en memoria.
    }
  }, []);
}

export function useStoreCartCount() {
  return useStoreCart((s) => s.lines.reduce((sum, l) => sum + l.quantity, 0));
}
