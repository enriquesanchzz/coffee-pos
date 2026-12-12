"use client";

import { useEffect } from "react";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

// Favoritos de la tienda: ids de producto guardados en el navegador. Igual
// que el carrito, se rehidratan al montar para que el HTML del servidor
// coincida.
const MAX_FAVORITES = 200;

export function sanitizeFavorites(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const ids = raw.filter((id): id is string => typeof id === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(id));
  return [...new Set(ids)].slice(0, MAX_FAVORITES);
}

type FavoritesState = {
  ids: string[];
  toggle: (productId: string) => boolean;
};

export const useStoreFavorites = create<FavoritesState>()(
  persist(
    (set, get) => ({
      ids: [],
      // Devuelve si quedó como favorito.
      toggle: (productId) => {
        const has = get().ids.includes(productId);
        set({ ids: has ? get().ids.filter((id) => id !== productId) : sanitizeFavorites([productId, ...get().ids]) });
        return !has;
      },
    }),
    {
      name: "pata-de-perro-favoritos",
      storage: createJSONStorage(() => localStorage),
      skipHydration: true,
      merge: (persisted, current) => ({
        ...current,
        ids: sanitizeFavorites((persisted as { ids?: unknown } | undefined)?.ids),
      }),
    }
  )
);

export function useHydrateStoreFavorites() {
  useEffect(() => {
    try {
      void useStoreFavorites.persist.rehydrate();
    } catch {
      // Sin almacenamiento (navegación privada): solo en memoria.
    }
  }, []);
}
