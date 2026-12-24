import "server-only";
import { zonedClock, zonedDateKey } from "./time";
import { availableDeliveryDates } from "./delivery-schedule-shared";

// Entregas programadas (lib/delivery-schedule-shared.ts) con el reloj del
// negocio: la zona horaria de Configuración → Negocio (syncAppTimeZone).
export function todayKey(now: Date = new Date()): string {
  return zonedDateKey(now);
}

export function zoneDeliveryDates(days: number[], cutoff: string | null, now: Date = new Date()): string[] {
  const { hour, minute } = zonedClock(now);
  return availableDeliveryDates({ days, cutoff, todayKey: zonedDateKey(now), nowMinutes: hour * 60 + minute });
}
