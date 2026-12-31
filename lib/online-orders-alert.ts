// Aviso de pedidos en línea en toda la app (rediseño UX del POS, fase 3):
// el contador se consulta desde el shell (components/layout/
// online-orders-context.tsx) para que un pedido nuevo se note en menos de
// 30 s aunque el cajero esté en otra pantalla.

// Cada cuánto se consulta. Con 15 s el peor caso queda en 15 s (más lo que
// tarde la consulta), bajo los 30 s del objetivo; al volver a la pestaña se
// consulta de inmediato.
export const ONLINE_ORDERS_POLL_MS = 15_000;

// Preferencia por dispositivo (cada caja decide si suena).
export const ORDER_SOUND_STORAGE_KEY = "pedidos-sonido";

export type OnlineOrderCounts = { nuevos: number; abiertos: number; registros: number };

// Cuántos pedidos llegaron desde la consulta anterior (0 en la primera: no
// se avisa de los que ya estaban al abrir la app).
export function newOrdersSince(previous: number | null, current: number): number {
  if (previous === null) return 0;
  return Math.max(0, current - previous);
}

export function newOrdersLabel(nuevos: number): string {
  return nuevos === 1 ? "1 nuevo" : `${nuevos} nuevos`;
}

export function newOrdersToast(arrived: number): string {
  return arrived === 1 ? "Llegó un pedido en línea." : `Llegaron ${arrived} pedidos en línea.`;
}

// Título de la pestaña con el contador, para notarlo con el navegador en
// otra pestaña: "(2) Punto de Venta". Quita un contador anterior.
export function titleWithCount(title: string, nuevos: number): string {
  const base = title.replace(/^\(\d+\)\s+/, "");
  return nuevos > 0 ? `(${nuevos}) ${base}` : base;
}
