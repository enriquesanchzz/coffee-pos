"use client";

import { useEffect } from "react";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

// Favoritos de la tienda: ids de producto guardados en el navegador. Igual
// que el carrito, se rehidratan al montar para que el HTML del servidor
// coincida. Con la sesión del cliente abierta también se guardan en su
// cuenta (/api/cuenta/favoritos) y aparecen en cualquier celular.
const MAX_FAVORITES = 200;

export function sanitizeFavorites(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const ids = raw.filter((id): id is string => typeof id === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(id));
  return [...new Set(ids)].slice(0, MAX_FAVORITES);
}

type FavoritesState = {
  ids: string[];
  toggle: (productId: string) => boolean;
  // Al cerrar sesión: se borran de este celular (siguen en la cuenta).
  clearLocal: () => void;
};

// Sesión abierta: cada cambio se manda a la cuenta.
let accountSync = false;
let pushTimer: ReturnType<typeof setTimeout> | null = null;

function pushToAccount(ids: string[]) {
  if (!accountSync) return;
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => {
    void fetch("/api/cuenta/favoritos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids }),
      keepalive: true,
    }).catch(() => {});
  }, 400);
}

export const useStoreFavorites = create<FavoritesState>()(
  persist(
    (set, get) => ({
      ids: [],
      // Devuelve si quedó como favorito.
      toggle: (productId) => {
        const has = get().ids.includes(productId);
        const ids = has ? get().ids.filter((id) => id !== productId) : sanitizeFavorites([productId, ...get().ids]);
        set({ ids });
        pushToAccount(ids);
        return !has;
      },
      clearLocal: () => {
        accountSync = false;
        set({ ids: [] });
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

// Rehidrata del navegador y, con sesión, junta los del celular con los de
// la cuenta (ninguno se pierde) y guarda la unión en la cuenta.
export function useHydrateStoreFavorites(signedIn = false) {
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await useStoreFavorites.persist.rehydrate();
      } catch {
        // Sin almacenamiento (navegación privada): solo en memoria.
      }
      if (!signedIn) return;
      try {
        const res = await fetch("/api/cuenta/favoritos", { cache: "no-store" });
        const data = (await res.json()) as { ok: boolean; ids?: string[] };
        if (cancelled || !data.ok) return;
        const server = sanitizeFavorites(data.ids);
        const local = useStoreFavorites.getState().ids;
        const merged = sanitizeFavorites([...local, ...server]);
        useStoreFavorites.setState({ ids: merged });
        accountSync = true;
        if (merged.length !== server.length) pushToAccount(merged);
      } catch {
        // Sin conexión: quedan los del celular.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [signedIn]);
}
