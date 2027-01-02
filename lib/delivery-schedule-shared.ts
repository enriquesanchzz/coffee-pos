// Entregas programadas por zona (Administración → Envíos). Sin imports de
// servidor: lo usan la tienda, Pedidos en línea, la hoja de ruta y las
// pruebas unitarias. Las fechas son claves "YYYY-MM-DD" en la zona horaria
// del negocio (lib/time.ts zonedDateKey).

export const ROUTE_SHEET_HREF = "/pedidos/ruta";
// Hasta cuántos días adelante se puede elegir la entrega.
export const DELIVERY_HORIZON_DAYS = 14;
// Cuántas fechas se ofrecen al cliente.
export const DELIVERY_DATE_CHOICES = 6;
export const FAIL_REASON_MAX = 200;
// Puntos de entrega y horarios por zona.
export const DELIVERY_POINT_MAX = 120;
export const DELIVERY_POINTS_MAX = 10;
export const TIME_SLOTS_MAX = 8;

export const WEEKDAYS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"] as const;
const WEEKDAYS_SHORT = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"] as const;
const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"] as const;
const MONTHS_SHORT = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"] as const;

// Motivos frecuentes de "No se pudo entregar" (el cliente los ve).
export const FAIL_REASONS = [
  "No había nadie para recibirlo",
  "No contestó el teléfono",
  "La dirección no se encontró",
  "El cliente pidió cambiar el día",
] as const;

export function isDateKey(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}

function keyParts(key: string) {
  const [y, m, d] = key.split("-").map(Number);
  return { y, m, d, weekday: new Date(Date.UTC(y, m - 1, d)).getUTCDay() };
}

export function weekdayOfKey(key: string): number {
  return keyParts(key).weekday;
}

function addDays(key: string, days: number) {
  const { y, m, d } = keyParts(key);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

// Días de reparto normalizados: enteros 0-6, sin repetir, en orden.
export function normalizeDeliveryDays(days: unknown): number[] {
  if (!Array.isArray(days)) return [];
  return [...new Set(days.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b);
}

export function isValidCutoff(value: string): boolean {
  const m = /^(\d{2}):(\d{2})$/.exec(value);
  return !!m && Number(m[1]) <= 23 && Number(m[2]) <= 59;
}

const SLOT = /^(\d{2}:\d{2})-(\d{2}:\d{2})$/;
// De una hora o del inicio de un horario.
const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

// Horario "10:00-12:00" con el fin después del inicio.
export function isTimeSlot(value: string): boolean {
  const m = SLOT.exec(value);
  return !!m && isValidCutoff(m[1]) && isValidCutoff(m[2]) && minutesOf(m[1]) < minutesOf(m[2]);
}

// Horarios normalizados: válidos, sin repetir, del más temprano al más tarde.
export function normalizeTimeSlots(slots: unknown): string[] {
  if (!Array.isArray(slots)) return [];
  return [...new Set(slots.filter((s): s is string => typeof s === "string" && isTimeSlot(s)))].sort();
}

// "10:00-12:00" → "10:00 a 12:00"; "09:00-11:00" → "9:00 a 11:00".
export function formatTimeSlot(slot: string): string {
  return slot.split("-").map((t) => t.replace(/^0(\d)/, "$1")).join(" a ");
}

// Días que se ofrecen, cada uno con los horarios que le quedan: hoy no salen
// los que ya empezaron, y sin horarios por delante hoy ya no se ofrece.
export type DeliveryDay = { date: string; times: string[] };
export function deliveryDays(dates: string[], slots: string[], todayKey: string, nowMinutes: number): DeliveryDay[] {
  if (slots.length === 0) return dates.map((date) => ({ date, times: [] }));
  return dates
    .map((date) => ({ date, times: date === todayKey ? slots.filter((s) => minutesOf(s) > nowMinutes) : slots }))
    .filter((d) => d.times.length > 0);
}

// Punto de entrega en la dirección del pedido: así lo ven Pedidos, la hoja de
// ruta, la caja y los avisos sin cambiar nada.
export const pointAddress = (point: string) => `Punto de entrega: ${point}`;

// Fechas en que se puede entregar en una zona, a partir de hoy:
// hoy solo si la zona reparte hoy y todavía no pasa la hora límite.
export function availableDeliveryDates(opts: {
  days: number[];
  cutoff: string | null;
  todayKey: string;
  // Minutos desde medianoche, en la zona del negocio.
  nowMinutes: number;
  horizon?: number;
  limit?: number;
}): string[] {
  const days = new Set(opts.days);
  if (days.size === 0) return [];
  const horizon = opts.horizon ?? DELIVERY_HORIZON_DAYS;
  const limit = opts.limit ?? DELIVERY_DATE_CHOICES;
  let sameDay = false;
  if (opts.cutoff && isValidCutoff(opts.cutoff)) {
    const [h, m] = opts.cutoff.split(":").map(Number);
    sameDay = opts.nowMinutes < h * 60 + m;
  }
  const out: string[] = [];
  for (let i = sameDay ? 0 : 1; i <= horizon && out.length < limit; i++) {
    const key = addDays(opts.todayKey, i);
    if (days.has(weekdayOfKey(key))) out.push(key);
  }
  return out;
}

// "Lunes, miércoles y viernes" / "Todos los días" / "De lunes a viernes".
export function deliveryDaysPhrase(days: number[]): string | null {
  const list = normalizeDeliveryDays(days);
  if (list.length === 0) return null;
  if (list.length === 7) return "Todos los días";
  if (list.join(",") === "1,2,3,4,5") return "De lunes a viernes";
  if (list.join(",") === "1,2,3,4,5,6") return "De lunes a sábado";
  // Domingo al final: la semana del negocio empieza en lunes.
  const ordered = [...list.filter((d) => d !== 0), ...list.filter((d) => d === 0)].map((d) => WEEKDAYS[d]);
  const text = ordered.length === 1 ? ordered[0] : `${ordered.slice(0, -1).join(", ")} y ${ordered.at(-1)}`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// "jueves 26 de diciembre", con "hoy"/"mañana" delante si aplica.
export function formatDeliveryDate(key: string, todayKey?: string): string {
  const { m, d, weekday } = keyParts(key);
  const base = `${WEEKDAYS[weekday]} ${d} de ${MONTHS[m - 1]}`;
  if (todayKey && key === todayKey) return `hoy, ${base}`;
  if (todayKey && key === addDays(todayKey, 1)) return `mañana, ${base}`;
  return base;
}

// Corto, para botones y etiquetas: "jue 26 dic".
export function shortDeliveryDate(key: string): string {
  const { m, d, weekday } = keyParts(key);
  return `${WEEKDAYS_SHORT[weekday]} ${d} ${MONTHS_SHORT[m - 1]}`;
}

export function cleanFailReason(value: unknown): string {
  const reason = typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
  if (!reason) throw new Error("Escribe o elige el motivo: el cliente lo ve en su pedido.");
  if (reason.length > FAIL_REASON_MAX) throw new Error(`El motivo puede tener hasta ${FAIL_REASON_MAX} caracteres.`);
  return reason;
}
