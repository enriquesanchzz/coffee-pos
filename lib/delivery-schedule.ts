import "server-only";
import { zonedClock, zonedDateKey } from "./time";
import { availableDeliveryDates, deliveryDays, type DeliveryDay } from "./delivery-schedule-shared";

// Entregas programadas (lib/delivery-schedule-shared.ts) con el reloj del
// negocio: la zona horaria de Configuración → Negocio (syncAppTimeZone).
export function todayKey(now: Date = new Date()): string {
  return zonedDateKey(now);
}

export function zoneDeliveryDays(
  zone: { deliveryDays: number[]; timeSlots: string[] },
  cutoff: string | null,
  now: Date = new Date()
): DeliveryDay[] {
  const { hour, minute } = zonedClock(now);
  const today = zonedDateKey(now);
  const nowMinutes = hour * 60 + minute;
  return deliveryDays(
    availableDeliveryDates({ days: zone.deliveryDays, cutoff, todayKey: today, nowMinutes }),
    zone.timeSlots,
    today,
    nowMinutes
  );
}
