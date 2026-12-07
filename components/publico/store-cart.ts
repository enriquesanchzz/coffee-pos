"use client";

import { useEffect } from "react";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

// Carrito de la tienda en línea: se guarda en el navegador del cliente (solo
// variante y cantidad; precio y existencias se consultan al abrir el
// carrito, /api/tienda/carrito). Se rehidrata al montar (useHydrateStoreCart)
// para que el HTML del servidor coincida.
export type StoreCartLine = { variantId: string; quantity: number };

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
      add: (variantId, quantity) =>
        set((state) => {
          const existing = state.lines.find((l) => l.variantId === variantId);
          if (existing) {
            return {
              lines: state.lines.map((l) => (l.variantId === variantId ? { ...l, quantity: l.quantity + quantity } : l)),
            };
          }
          return { lines: [...state.lines, { variantId, quantity }] };
        }),
      setQuantity: (variantId, quantity) =>
        set((state) => ({
          lines: state.lines
            .map((l) => (l.variantId === variantId ? { ...l, quantity } : l))
            .filter((l) => l.quantity > 0),
        })),
      remove: (variantId) => set((state) => ({ lines: state.lines.filter((l) => l.variantId !== variantId) })),
      clear: () => set({ lines: [] }),
    }),
    {
      name: "pata-de-perro-carrito",
      storage: createJSONStorage(() => localStorage),
      skipHydration: true,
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
