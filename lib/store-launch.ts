import { zonedDateKey, zonedClock, zonedStartOfDay } from "./time";

// Apertura de la tienda en línea (Configuración → Tienda en línea →
// "Abre al público"). Antes de esa fecha patadeperro.club muestra "En
// construcción" con cuenta regresiva, el registro y cómo funcionan los
// niveles (components/publico/store-coming-soon.tsx); no se puede ver el
// catálogo, ni comprar, ni dejar avisos. Al llegar la fecha la tienda abre
// sola, si "Tienda en línea" está encendida. Sin fecha: manda solo el
// interruptor, como antes. Sin imports de servidor.

export type LaunchState = { onlineStoreEnabled: boolean; storeLaunchAt: Date | number | null };

const ms = (d: Date | number | null) => (d === null ? null : typeof d === "number" ? d : d.getTime());

// ¿Todavía no abre? (hay fecha y no ha llegado)
export function storeComingSoon(state: Pick<LaunchState, "storeLaunchAt">, now: Date | number = Date.now()): boolean {
  const at = ms(state.storeLaunchAt);
  return at !== null && ms(now)! < at;
}

// ¿El público puede ver el catálogo y comprar?
export function storeOpenNow(state: LaunchState, now: Date | number = Date.now()): boolean {
  return state.onlineStoreEnabled && !storeComingSoon(state, now);
}

// Fecha y hora capturadas ("2027-01-04", "09:00") en la zona del negocio.
export function parseLaunchAt(date: string, time: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Elige la fecha de apertura.");
  const t = time.trim() || "00:00";
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(t);
  if (!m) throw new Error("La hora de apertura debe ser HH:MM, por ejemplo 09:00.");
  const start = zonedStartOfDay(date);
  if (Number.isNaN(start.getTime())) throw new Error("La fecha de apertura no es válida.");
  return new Date(start.getTime() + (Number(m[1]) * 60 + Number(m[2])) * 60_000);
}

// Para los campos del formulario.
export function launchInputs(at: Date | number | null): { date: string; time: string } {
  if (at === null) return { date: "", time: "" };
  const { hour, minute } = zonedClock(at);
  return { date: zonedDateKey(at), time: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}` };
}

// Cuenta regresiva: días, horas, minutos y segundos que faltan.
export function launchCountdownParts(leftMs: number) {
  const s = Math.max(0, Math.floor(leftMs / 1000));
  return { days: Math.floor(s / 86400), hours: Math.floor((s % 86400) / 3600), minutes: Math.floor((s % 3600) / 60), seconds: s % 60 };
}
