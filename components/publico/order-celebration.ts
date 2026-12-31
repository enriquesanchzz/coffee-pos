"use client";

import { create } from "zustand";

// Pedido recién hecho: su página lo celebra una sola vez. Vive en memoria:
// al recargar o volver a abrir el enlace ya solo se ve cómo va.
export const useOrderCelebration = create<{ token: string | null }>(() => ({ token: null }));

export const celebrateOrder = (token: string) => useOrderCelebration.setState({ token });
