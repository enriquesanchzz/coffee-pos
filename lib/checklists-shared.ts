// Checklists del negocio (apertura, cierre, revisión semanal). Reglas puras:
// periodo de cada lista (se "reinicia" sola al cambiar de día o de semana),
// avance, validación del editor e historial.

export const CHECKLISTS_HREF = "/checklists";
export const CHECKLISTS_ADMIN_HREF = "/configuracion/checklists";
export const CHECKLIST_NAME_MAX = 60;
export const CHECKLIST_ITEM_MAX = 120;
export const CHECKLIST_MAX_ITEMS = 30;
export const CHECKLIST_HISTORY = { DIARIA: 14, SEMANAL: 8 } as const;

export const CHECKLIST_FREQUENCIES = {
  DIARIA: "Todos los días",
  SEMANAL: "Cada semana",
} as const;
export type ChecklistFrequency = keyof typeof CHECKLIST_FREQUENCIES;
export const isChecklistFrequency = (v: unknown): v is ChecklistFrequency => typeof v === "string" && v in CHECKLIST_FREQUENCIES;

function keyToDate(key: string) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}
function dateToKey(date: Date) {
  return date.toISOString().slice(0, 10);
}
function shiftKey(key: string, days: number) {
  const date = keyToDate(key);
  date.setUTCDate(date.getUTCDate() + days);
  return dateToKey(date);
}

// Lunes de la semana de `dateKey`.
export function weekStartKey(dateKey: string) {
  const weekday = (keyToDate(dateKey).getUTCDay() + 6) % 7; // 0 = lunes
  return shiftKey(dateKey, -weekday);
}

export function periodKeyFor(frequency: ChecklistFrequency, todayKey: string) {
  return frequency === "SEMANAL" ? weekStartKey(todayKey) : todayKey;
}

// Periodos recientes (el actual primero).
export function recentPeriods(frequency: ChecklistFrequency, todayKey: string, count: number = CHECKLIST_HISTORY[frequency]) {
  const current = periodKeyFor(frequency, todayKey);
  const step = frequency === "SEMANAL" ? -7 : -1;
  return Array.from({ length: count }, (_, i) => shiftKey(current, i * step));
}

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const WEEKDAYS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];

export function periodLabel(frequency: ChecklistFrequency, periodKey: string, todayKey: string) {
  const date = keyToDate(periodKey);
  const dayMonth = `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`;
  if (frequency === "SEMANAL") {
    return periodKey === weekStartKey(todayKey) ? `Esta semana (desde el lun ${dayMonth})` : `Semana del ${dayMonth}`;
  }
  if (periodKey === todayKey) return `Hoy, ${WEEKDAYS[date.getUTCDay()]} ${dayMonth}`;
  if (periodKey === shiftKey(todayKey, -1)) return `Ayer, ${WEEKDAYS[date.getUTCDay()]} ${dayMonth}`;
  return `${WEEKDAYS[date.getUTCDay()]} ${dayMonth}`;
}

export function progress(total: number, done: number) {
  const capped = Math.min(done, total);
  return {
    done: capped,
    total,
    complete: total > 0 && capped >= total,
    percent: total === 0 ? 0 : Math.round((capped / total) * 100),
  };
}

export type ChecklistInput = { name: string; frequency: ChecklistFrequency; items: string[] };

// El editor manda los puntos uno por renglón.
export function parseChecklistInput(raw: { name?: unknown; frequency?: unknown; items?: unknown }): ChecklistInput {
  const name = typeof raw.name === "string" ? raw.name.trim().replace(/\s+/g, " ") : "";
  if (name.length < 3) throw new Error("Escribe el nombre de la lista (mínimo 3 letras).");
  if (name.length > CHECKLIST_NAME_MAX) throw new Error(`El nombre es muy largo (máximo ${CHECKLIST_NAME_MAX} letras).`);
  if (!isChecklistFrequency(raw.frequency)) throw new Error("Elige cada cuándo se hace.");
  const lines = typeof raw.items === "string" ? raw.items.split("\n") : [];
  const items: string[] = [];
  const seen = new Set<string>();
  for (const line of lines) {
    const label = line.replace(/^\s*[-*•]\s*/, "").trim().replace(/\s+/g, " ");
    if (!label) continue;
    if (label.length > CHECKLIST_ITEM_MAX) throw new Error(`"${label.slice(0, 30)}…" es muy largo (máximo ${CHECKLIST_ITEM_MAX} letras).`);
    const key = label.toLocaleLowerCase("es-MX");
    if (seen.has(key)) continue;
    seen.add(key);
    items.push(label);
  }
  if (items.length === 0) throw new Error("Agrega al menos un punto (uno por renglón).");
  if (items.length > CHECKLIST_MAX_ITEMS) throw new Error(`Máximo ${CHECKLIST_MAX_ITEMS} puntos por lista.`);
  return { name, frequency: raw.frequency, items };
}

// Al guardar el editor: qué puntos se quedan (mismo texto → mismo id y su
// historial), cuáles se agregan y cuáles se quitan.
export function planItemChanges(existing: { id: string; label: string }[], labels: string[]) {
  const byLabel = new Map(existing.map((e) => [e.label.toLocaleLowerCase("es-MX"), e]));
  const keep: { id: string; label: string; sortOrder: number }[] = [];
  const create: { label: string; sortOrder: number }[] = [];
  labels.forEach((label, sortOrder) => {
    const match = byLabel.get(label.toLocaleLowerCase("es-MX"));
    if (match) {
      keep.push({ id: match.id, label, sortOrder });
      byLabel.delete(label.toLocaleLowerCase("es-MX"));
    } else {
      create.push({ label, sortOrder });
    }
  });
  return { keep, create, remove: [...byLabel.values()].map((e) => e.id) };
}
