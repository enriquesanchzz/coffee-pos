"use client";

import { useEffect } from "react";
import type { StoreEventKind } from "@/lib/store-analytics-shared";

// Analítica propia de la tienda (lib/store-analytics.ts). Números al azar,
// sin datos del cliente: uno por navegador (localStorage) y uno por visita
// (sessionStorage, se acaba al cerrar la pestaña). Con "No rastrear" (Do
// Not Track / Global Privacy Control) no se manda nada.

const VISITOR_KEY = "pdp-visitante";
const SESSION_KEY = "pdp-visita";
// La visita ya se contó (los efectos de la página corren antes que el del marco).
const COUNTED_KEY = "pdp-visita-contada";

function randomKey() {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function optedOut() {
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
  return nav.doNotTrack === "1" || nav.globalPrivacyControl === true;
}

function ids(): { visitorId: string; sessionId: string } | null {
  try {
    let visitorId = localStorage.getItem(VISITOR_KEY);
    if (!visitorId) {
      visitorId = randomKey();
      localStorage.setItem(VISITOR_KEY, visitorId);
    }
    let sessionId = sessionStorage.getItem(SESSION_KEY);
    if (!sessionId) {
      sessionId = randomKey();
      sessionStorage.setItem(SESSION_KEY, sessionId);
    }
    return { visitorId, sessionId };
  } catch {
    // Navegación privada sin almacenamiento: no se cuenta.
    return null;
  }
}

export function trackStoreEvent(type: StoreEventKind, data: Record<string, string | number> = {}) {
  if (typeof window === "undefined" || optedOut()) return;
  const id = ids();
  if (!id) return;
  try {
    void fetch("/api/tienda/evento", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type, visitorId: id.visitorId, sessionId: id.sessionId, path: location.pathname, ...data }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Nunca rompe la tienda.
  }
}

// En el marco de la tienda (StoreShell): cuenta la visita una vez, con su fuente.
export function StoreVisitTracker() {
  useEffect(() => {
    if (optedOut() || !ids()) return;
    try {
      if (sessionStorage.getItem(COUNTED_KEY)) return;
      sessionStorage.setItem(COUNTED_KEY, "1");
    } catch {
      return;
    }
    const utm = new URLSearchParams(location.search).get("utm_source") ?? "";
    trackStoreEvent("VISITA", { referrer: document.referrer.slice(0, 500), utmSource: utm.slice(0, 40) });
  }, []);
  return null;
}

// Ficha del producto.
export function ProductViewTracker({ productId }: { productId: string }) {
  useEffect(() => {
    trackStoreEvent("VISTA_PRODUCTO", { productId });
  }, [productId]);
  return null;
}
