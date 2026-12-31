// Zonas de envío (Administración → Envíos), sin dependencias del servidor:
// lo usan la tienda, el carrito, la caja y las pruebas unitarias.
import type { DeliveryZoneOption } from "./settings-shared";
import { formatStorePrice } from "./utils";

export const ZONE_NAME_MAX = 60;
export const ZONE_AREA_MAX = 300;
export const ZONE_FEE_MAX = 2000;

// Costo del envío de un pedido: el de su zona, o gratis si el subtotal
// llega al "envío gratis desde" de esa zona.
export function deliveryFeeFor(subtotal: number, zoneFee: number, freeFrom: number | null): number {
  if (freeFrom !== null && subtotal >= freeFrom) return 0;
  return zoneFee;
}

// "Centro", "Centro y Norte", "Centro, Norte y Sur", "4 zonas".
export function zonesPhrase(zones: Pick<DeliveryZoneOption, "name">[]): string | null {
  const names = zones.map((z) => z.name.trim()).filter(Boolean);
  if (names.length === 0) return null;
  if (names.length > 3) return `${names.length} zonas`;
  if (names.length === 1) return names[0];
  return `${names.slice(0, -1).join(", ")} y ${names[names.length - 1]}`;
}

// Para "Envío $35" / "Envío desde $35": el costo más bajo de las zonas
// activas y si alguna cuesta más.
export function deliveryFeeSummary(zones: Pick<DeliveryZoneOption, "fee">[]): { fee: number; varies: boolean } {
  if (zones.length === 0) return { fee: 0, varies: false };
  const fees = zones.map((z) => z.fee);
  const min = Math.min(...fees);
  return { fee: min, varies: Math.max(...fees) !== min };
}

// Para "Gratis desde $X": el envío gratis más bajo de las zonas activas y
// si cambia de una zona a otra (alguna con otro monto o sin envío gratis).
export function freeDeliverySummary(zones: Pick<DeliveryZoneOption, "freeFrom">[]): { from: number | null; varies: boolean } {
  const values = zones.map((z) => z.freeFrom);
  const set = values.filter((v): v is number => v !== null);
  if (set.length === 0) return { from: null, varies: false };
  return { from: Math.min(...set), varies: new Set(values).size > 1 };
}

export const FREE_FROM_MAX = 100000;

// "Zona Centro", pero no "Zona Zona Urbana…" cuando el nombre ya empieza con
// "Zona" (como la zona de la tienda). Avisos, tablero de pedidos, hoja de
// ruta y bitácora.
export function zoneLabel(name: string): string {
  const n = name.trim();
  return /^zona\b/i.test(n) ? n : `Zona ${n}`;
}

// --- Carrito: envío antes de elegir zona -------------------------------------
// El mismo cálculo que el pedido (deliveryFeeFor), con todas las zonas a la vez.

export type CartDelivery = { enabled: boolean; zones: Pick<DeliveryZoneOption, "fee" | "freeFrom">[] };

// "Total con envío" si cuesta lo mismo en todas las zonas; si no, el total va
// sin envío (se sabe al elegir la zona). Solo recoger en tienda: "Total".
export function cartShipping(subtotal: number, delivery: CartDelivery): { label: string; fee: number } {
  if (!delivery.enabled) return { label: "Total", fee: 0 };
  const fees = new Set(delivery.zones.map((z) => deliveryFeeFor(subtotal, z.fee, z.freeFrom)));
  if (fees.size !== 1) return { label: "Total sin envío", fee: 0 };
  return { label: "Total con envío", fee: [...fees][0] };
}

// Barra de envío gratis. null: no se muestra (sin envío a domicilio, sin costo
// o con alguna zona que nunca es gratis). Con montos distintos cuenta el más
// alto: "gratis" se dice cuando lo es en todas.
export function freeDeliveryProgress(
  subtotal: number,
  delivery: CartDelivery
): { done: boolean; missing: number; fraction: number; text: string } | null {
  const paid = delivery.enabled ? delivery.zones.filter((z) => z.fee > 0) : [];
  if (paid.length === 0 || paid.some((z) => z.freeFrom === null)) return null;
  const target = Math.max(...paid.map((z) => z.freeFrom!));
  if (subtotal >= target) return { done: true, missing: 0, fraction: 1, text: "¡Envío gratis!" };
  const missing = Math.round((target - subtotal) * 100) / 100;
  const { fee, varies } = deliveryFeeSummary(delivery.zones);
  return {
    done: false,
    missing,
    fraction: Math.max(0, subtotal / target),
    text: varies
      ? `Con ${formatStorePrice(missing)} más, tu envío es gratis`
      : `Envío ${formatStorePrice(fee)}. Con ${formatStorePrice(missing)} más, es gratis`,
  };
}
