// Estado de caducidad de lo que hay en existencia (lotes de
// lib/pet-stock.ts). Compartido por servidor y navegador.
export type ExpiryLot = { date: string | null; quantity: number };

export const EXPIRY_ALERT_DAYS = 30;

function daysBetween(fromKey: string, toKey: string) {
  return Math.round((Date.parse(`${toKey}T00:00:00Z`) - Date.parse(`${fromKey}T00:00:00Z`)) / 86_400_000);
}

export function expirySummary(lots: ExpiryLot[], todayKey: string) {
  let expired = 0;
  let soon = 0;
  let nextDate: string | null = null;
  for (const lot of lots) {
    if (!lot.date || lot.quantity <= 0) continue;
    const days = daysBetween(todayKey, lot.date);
    if (days < 0) expired += lot.quantity;
    else {
      if (days <= EXPIRY_ALERT_DAYS) soon += lot.quantity;
      if (!nextDate || lot.date < nextDate) nextDate = lot.date;
    }
  }
  return { expired, soon, nextDate };
}

export function lotStatus(date: string | null, todayKey: string): "vencido" | "pronto" | "ok" | "sin-fecha" {
  if (!date) return "sin-fecha";
  const days = daysBetween(todayKey, date);
  if (days < 0) return "vencido";
  return days <= EXPIRY_ALERT_DAYS ? "pronto" : "ok";
}

export function formatExpiry(date: string) {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("es-MX", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}
