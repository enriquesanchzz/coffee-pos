// Calendario de temporadas: fechas que se repiten cada año (Navidad, Día del
// Perro…). Reglas puras con fechas "YYYY-MM-DD" en la zona de la sucursal.

export const SEASONS_HREF = "/promociones/temporadas";
export const MAX_LEAD_DAYS = 90;
export const SEASON_NOTES_MAX = 300;

export type SeasonDates = { startMonth: number; startDay: number; endMonth: number; endDay: number };
export type SeasonStatus = "EN_CURSO" | "PROXIMA" | "MAS_ADELANTE";

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
export const MONTH_NAMES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

const pad = (n: number) => String(n).padStart(2, "0");
const key = (year: number, month: number, day: number) => `${year}-${pad(month)}-${pad(day)}`;
const md = (month: number, day: number) => month * 100 + day;

function daysBetween(fromKey: string, toKey: string) {
  return Math.round((Date.parse(`${toKey}T00:00:00Z`) - Date.parse(`${fromKey}T00:00:00Z`)) / 86_400_000);
}

// Sin 29 de febrero: cambia de año en año.
export function isValidMonthDay(month: number, day: number) {
  return Number.isInteger(month) && Number.isInteger(day) && month >= 1 && month <= 12 && day >= 1 && day <= DAYS_IN_MONTH[month - 1];
}

// Fechas de la temporada en un año dado (si cruza el año, termina en el siguiente).
export function occurrenceIn(season: SeasonDates, year: number) {
  const crosses = md(season.endMonth, season.endDay) < md(season.startMonth, season.startDay);
  return {
    startKey: key(year, season.startMonth, season.startDay),
    endKey: key(crosses ? year + 1 : year, season.endMonth, season.endDay),
  };
}

// La que está en curso o la próxima, contando desde hoy.
export function currentOrNext(season: SeasonDates, todayKey: string) {
  const year = Number(todayKey.slice(0, 4));
  for (const y of [year - 1, year, year + 1]) {
    const occ = occurrenceIn(season, y);
    if (occ.endKey >= todayKey) return occ;
  }
  return occurrenceIn(season, year + 1);
}

// La misma temporada un año antes (para comparar ventas).
export function previousOccurrence(occ: { startKey: string }, season: SeasonDates) {
  return occurrenceIn(season, Number(occ.startKey.slice(0, 4)) - 1);
}

export function seasonStatus(season: SeasonDates & { leadDays: number }, todayKey: string) {
  const occ = currentOrNext(season, todayKey);
  const daysUntil = daysBetween(todayKey, occ.startKey);
  const status: SeasonStatus = daysUntil <= 0 ? "EN_CURSO" : daysUntil <= season.leadDays ? "PROXIMA" : "MAS_ADELANTE";
  return { ...occ, daysUntil: Math.max(0, daysUntil), daysLeft: daysBetween(todayKey, occ.endKey), status };
}

// "1 – 31 dic", "20 dic – 6 ene", "14 feb".
export function formatSeasonRange(season: SeasonDates) {
  const start = `${season.startDay} ${MONTHS[season.startMonth - 1]}`;
  const end = `${season.endDay} ${MONTHS[season.endMonth - 1]}`;
  if (season.startMonth === season.endMonth && season.startDay === season.endDay) return start;
  if (season.startMonth === season.endMonth && season.endDay > season.startDay) return `${season.startDay} – ${end}`;
  return `${start} – ${end}`;
}

export function statusPhrase(s: { status: SeasonStatus; daysUntil: number; daysLeft: number }) {
  if (s.status === "EN_CURSO") return s.daysLeft === 0 ? "En curso · último día" : `En curso · quedan ${s.daysLeft + 1} días`;
  if (s.daysUntil === 1) return "Empieza mañana";
  return `Empieza en ${s.daysUntil} días`;
}

// "Día de Reyes empieza en 3 días", para el Resumen.
export function seasonSentence(s: { name: string; status: SeasonStatus; daysUntil: number; daysLeft: number }) {
  const inDays = (n: number) => (n === 1 ? "mañana" : `en ${n} días`);
  if (s.status === "EN_CURSO") return s.daysLeft === 0 ? `${s.name} termina hoy` : `${s.name} termina ${inDays(s.daysLeft)}`;
  return `${s.name} empieza ${inDays(s.daysUntil)}`;
}

export type SeasonInput = SeasonDates & { name: string; leadDays: number; notes: string };

export function parseSeasonInput(raw: Partial<Record<keyof SeasonInput, unknown>>): SeasonInput {
  const name = String(raw.name ?? "")
    .replace(/\s+/g, " ")
    .trim();
  if (name.length < 3 || name.length > 60) throw new Error("El nombre va de 3 a 60 caracteres.");
  const [startMonth, startDay, endMonth, endDay, leadDays] = [raw.startMonth, raw.startDay, raw.endMonth, raw.endDay, raw.leadDays].map(Number);
  if (!isValidMonthDay(startMonth, startDay)) throw new Error("Revisa la fecha de inicio.");
  if (!isValidMonthDay(endMonth, endDay)) throw new Error("Revisa la fecha de fin.");
  if (!Number.isInteger(leadDays) || leadDays < 0 || leadDays > MAX_LEAD_DAYS) {
    throw new Error(`El aviso va de 0 a ${MAX_LEAD_DAYS} días antes.`);
  }
  const span = daysBetween(occurrenceIn({ startMonth, startDay, endMonth, endDay }, 2025).startKey, occurrenceIn({ startMonth, startDay, endMonth, endDay }, 2025).endKey);
  if (span > 92) throw new Error("Una temporada dura hasta 3 meses.");
  const notes = String(raw.notes ?? "").trim();
  if (notes.length > SEASON_NOTES_MAX) throw new Error(`Las notas pueden tener hasta ${SEASON_NOTES_MAX} caracteres.`);
  return { name, startMonth, startDay, endMonth, endDay, leadDays, notes };
}

// Cambio contra el año pasado, en %; null si no hubo ventas.
export function changePercent(current: number, previous: number) {
  if (!(previous > 0)) return null;
  return Math.round(((current - previous) / previous) * 100);
}
