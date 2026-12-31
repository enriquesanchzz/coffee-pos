"use client";

import { create } from "zustand";

// El buscador de la barra de arriba (store-nav.tsx) y el catálogo
// (store-catalog.tsx) comparten lo escrito: con el catálogo abierto filtra
// al escribir; en otra página se busca con Enter. Solo se usa en el navegador.
// "typedIn" es la página donde se escribió lo que sigue en el buscador.
type StoreSearch = { text: string; typedIn: string | null; onType: ((text: string) => void) | null };

export const useStoreSearch = create<StoreSearch>()(() => ({ text: "", typedIn: null, onType: null }));

export function typeStoreSearch(text: string) {
  useStoreSearch.setState({ text, typedIn: window.location.pathname });
  useStoreSearch.getState().onType?.(text);
}
