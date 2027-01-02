"use client";

// Lo que va escrito en el pedido, en esta pestaña: sobrevive a recargar y a
// entrar a la cuenta a medio camino. Se borra al hacer el pedido o al cerrar
// la pestaña.
const KEY = "pata-de-perro-pedido";

export type CheckoutDraft = Partial<
  Record<"fulfillment" | "zoneId" | "place" | "date" | "time" | "name" | "phone" | "street" | "hint" | "notes" | "payment", string>
>;

export function readDraft(): CheckoutDraft {
  try {
    const raw = JSON.parse(sessionStorage.getItem(KEY) ?? "{}") as Record<string, unknown>;
    return Object.fromEntries(Object.entries(raw ?? {}).filter(([, v]) => typeof v === "string" && v.length <= 400)) as CheckoutDraft;
  } catch {
    return {};
  }
}

export function saveDraft(draft: CheckoutDraft) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(draft));
  } catch {
    // Sin almacenamiento (navegación privada): solo en memoria.
  }
}

export function clearDraft() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {}
}
