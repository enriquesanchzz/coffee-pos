// Papelera (Administración → Papelera). Reglas puras: tipos, plazo y textos.
// Ver lib/trash.ts.

export const TRASH_HREF = "/administracion/papelera";
export const TRASH_DAYS = 30;

export const TRASH_KINDS = {
  PRODUCTO: "Producto",
  INSUMO: "Insumo",
  GASTO: "Gasto",
  TEMPORADA: "Temporada",
  COLECCION: "Colección",
  MASCOTA: "Mascota",
} as const;
export type TrashKind = keyof typeof TRASH_KINDS;
export const isTrashKind = (v: unknown): v is TrashKind => typeof v === "string" && v in TRASH_KINDS;

const DAY_MS = 24 * 60 * 60 * 1000;

export function trashExpiry(deletedAt: Date, days = TRASH_DAYS) {
  return new Date(deletedAt.getTime() + days * DAY_MS);
}

// Días completos que le quedan (0 = se borra hoy).
export function daysLeft(expiresAt: Date, now = new Date()) {
  return Math.max(0, Math.ceil((expiresAt.getTime() - now.getTime()) / DAY_MS) - 1);
}

export function daysLeftLabel(expiresAt: Date, now = new Date()) {
  const days = daysLeft(expiresAt, now);
  return days === 0 ? "Se borra hoy" : days === 1 ? "Queda 1 día" : `Quedan ${days} días`;
}

// Copia "plana" de una fila de Prisma para guardarla en JSON (Decimal y
// fechas como texto) y volver a crearla con prisma.x.create({ data }).
export type JsonRow = { [key: string]: string | number | boolean | null | JsonRow | (string | number | boolean | null | JsonRow)[] };
export function snapshotRow<T extends object>(row: T): JsonRow {
  return JSON.parse(JSON.stringify(row)) as JsonRow;
}

// Resumen por tipo para el encabezado de la papelera.
export function countByKind(items: { kind: string }[]) {
  const counts = Object.fromEntries(Object.keys(TRASH_KINDS).map((k) => [k, 0])) as Record<TrashKind, number>;
  for (const item of items) if (isTrashKind(item.kind)) counts[item.kind]++;
  return counts;
}
