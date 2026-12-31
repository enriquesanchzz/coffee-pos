"use client";

import { create } from "zustand";

// El buscador de la barra de arriba (store-nav.tsx) y el catálogo
// (store-catalog.tsx) comparten lo escrito: con el catálogo abierto filtra
// al escribir; en otra página se busca con Enter. Solo se usa en el navegador.
type StoreSearch = { text: string; onType: ((text: string) => void) | null };

export const useStoreSearch = create<StoreSearch>()(() => ({ text: "", onType: null }));

export function typeStoreSearch(text: string) {
  useStoreSearch.setState({ text });
  useStoreSearch.getState().onType?.(text);
}
