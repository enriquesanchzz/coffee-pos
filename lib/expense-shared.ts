import type { ExpenseCategory } from "@prisma/client";

// Gastos de operación (modelo Expense). Sin imports de servidor: lo usan
// también los componentes de cliente y las pruebas unitarias.

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  "RENTA",
  "NOMINA",
  "SERVICIOS",
  "MANTENIMIENTO",
  "OPERACION",
  "PUBLICIDAD",
  "COMISIONES",
  "IMPUESTOS",
  "OTRO",
];

export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  RENTA: "Renta",
  NOMINA: "Nómina y sueldos",
  SERVICIOS: "Luz, agua, gas e internet",
  MANTENIMIENTO: "Mantenimiento y reparaciones",
  OPERACION: "Limpieza y operación",
  PUBLICIDAD: "Publicidad",
  COMISIONES: "Comisiones de banco y terminal",
  IMPUESTOS: "Impuestos y trámites",
  OTRO: "Otro",
};

export const MAX_EXPENSE = 1_000_000;

// "2026-12" → { year, month } o null si no es un mes válido.
export function parseMonthKey(key: string | undefined | null) {
  const m = /^(\d{4})-(\d{2})$/.exec(key ?? "");
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  if (month < 1 || month > 12 || year < 2000 || year > 2100) return null;
  return { year, month };
}

export function monthKey(year: number, month: number) {
  return `${year}-${String(month).padStart(2, "0")}`;
}

export function shiftMonth(key: string, delta: number) {
  const { year, month } = parseMonthKey(key)!;
  const index = year * 12 + (month - 1) + delta;
  return monthKey(Math.floor(index / 12), (index % 12) + 1);
}

function daysInMonth(year: number, month: number) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

// Primer y último día del mes como "YYYY-MM-DD".
export function monthRange(key: string) {
  const { year, month } = parseMonthKey(key)!;
  return { from: `${key}-01`, to: `${key}-${String(daysInMonth(year, month)).padStart(2, "0")}` };
}

// Mismo día en otro mes; si no existe (31 → febrero), el último del mes.
export function sameDayInMonth(dateKey: string, targetMonth: string) {
  const day = Number(dateKey.slice(8, 10));
  const { year, month } = parseMonthKey(targetMonth)!;
  return `${targetMonth}-${String(Math.min(day, daysInMonth(year, month))).padStart(2, "0")}`;
}

// "YYYY-MM-DD" real (rechaza 2026-02-30).
export function isDateKey(key: unknown): key is string {
  if (typeof key !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
  const d = new Date(`${key}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === key;
}

// Columna @db.Date ↔ "YYYY-MM-DD" (Prisma la maneja como medianoche UTC).
export function dateKeyToDb(key: string) {
  return new Date(`${key}T00:00:00Z`);
}
export function dbDateToKey(date: Date) {
  return date.toISOString().slice(0, 10);
}

// Utilidad neta del periodo: margen de lo vendido (ingresos sin IVA − costo)
// menos gastos. El margen % es sobre los ingresos.
export function netProfit(input: { revenue: number; cogs: number; expenses: number }) {
  const grossProfit = Math.round((input.revenue - input.cogs) * 100) / 100;
  const net = Math.round((grossProfit - input.expenses) * 100) / 100;
  return {
    grossProfit,
    netProfit: net,
    netMarginPct: input.revenue > 0 ? (net / input.revenue) * 100 : 0,
  };
}
