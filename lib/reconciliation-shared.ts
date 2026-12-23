// Conciliación de pagos (Reportes → Conciliación). Lógica pura: se prueba
// en tests/unit/conciliacion.test.ts.

export const CONCILIACION_HREF = "/reportes/conciliacion";

export const RECONCILED_METHODS = ["TARJETA", "TRANSFERENCIA"] as const;
export type ReconciledMethod = (typeof RECONCILED_METHODS)[number];

export const RECONCILED_METHOD_LABELS: Record<ReconciledMethod, string> = {
  TARJETA: "Tarjeta",
  TRANSFERENCIA: "Transferencia",
};

export function isReconciledMethod(value: unknown): value is ReconciledMethod {
  return typeof value === "string" && (RECONCILED_METHODS as readonly string[]).includes(value);
}

// Centavos: menos de medio centavo de diferencia cuadra.
const TOLERANCE = 0.005;

function round2(value: number) {
  return Math.round(value * 100) / 100;
}

// Diferencia = recibido + comisión − esperado. Positiva: entró de más;
// negativa: falta dinero.
export function reconciliationDifference(input: { expected: number; received: number; fee: number }) {
  return round2(input.received + input.fee - input.expected);
}

export type DayStatus = "pendiente" | "cuadra" | "diferencia" | "cambio";

// "cambio": se concilió y después cambió lo esperado (una anulación o
// devolución posterior): hay que revisarlo de nuevo.
export function dayStatus(input: {
  expected: number;
  reconciliation: { expected: number; received: number; fee: number } | null;
}): DayStatus {
  const rec = input.reconciliation;
  if (!rec) return "pendiente";
  if (Math.abs(round2(rec.expected) - round2(input.expected)) >= TOLERANCE) return "cambio";
  return Math.abs(reconciliationDifference(rec)) < TOLERANCE ? "cuadra" : "diferencia";
}

export const DAY_STATUS_LABELS: Record<DayStatus, string> = {
  pendiente: "Pendiente",
  cuadra: "Cuadra",
  diferencia: "Con diferencia",
  cambio: "Cambió, revisar",
};

// Comisión como porcentaje de lo cobrado (para comparar con lo que dice el
// contrato de la terminal).
export function feePercent(fee: number, expected: number) {
  return expected > 0 ? round2((fee / expected) * 100) : 0;
}

export type DayInput = {
  date: string;
  method: ReconciledMethod;
  charged: number;
  refunded: number;
  payments: number;
};

export type DayRow = DayInput & {
  expected: number;
  status: DayStatus;
  reconciliation: {
    expected: number;
    received: number;
    fee: number;
    difference: number;
    note: string | null;
    by: string | null;
  } | null;
};

export function buildDayRows(
  days: DayInput[],
  reconciliations: { date: string; method: ReconciledMethod; expected: number; received: number; fee: number; note: string | null; by: string | null }[]
): DayRow[] {
  const byKey = new Map(reconciliations.map((r) => [`${r.date}|${r.method}`, r]));
  const keys = new Set([...days.map((d) => `${d.date}|${d.method}`), ...byKey.keys()]);
  const daysByKey = new Map(days.map((d) => [`${d.date}|${d.method}`, d]));
  const rows: DayRow[] = [];
  for (const key of keys) {
    const [date, method] = key.split("|") as [string, ReconciledMethod];
    const day = daysByKey.get(key) ?? { date, method, charged: 0, refunded: 0, payments: 0 };
    const expected = round2(day.charged - day.refunded);
    const rec = byKey.get(key) ?? null;
    rows.push({
      ...day,
      expected,
      status: dayStatus({ expected, reconciliation: rec }),
      reconciliation: rec
        ? {
            expected: rec.expected,
            received: rec.received,
            fee: rec.fee,
            // Contra lo esperado de hoy (si cambió después, la diferencia
            // también).
            difference: reconciliationDifference({ expected, received: rec.received, fee: rec.fee }),
            note: rec.note,
            by: rec.by,
          }
        : null,
    });
  }
  // Más reciente primero; tarjeta antes que transferencia.
  return rows.sort((a, b) => (a.date === b.date ? a.method.localeCompare(b.method) : b.date.localeCompare(a.date)));
}

export function summarizeRows(rows: DayRow[]) {
  const summary = {
    expected: 0,
    received: 0,
    reconciledExpected: 0,
    fees: 0,
    difference: 0,
    pending: 0,
    withDifference: 0,
  };
  for (const row of rows) {
    summary.expected += row.expected;
    if (row.reconciliation) {
      summary.received += row.reconciliation.received;
      summary.reconciledExpected += row.reconciliation.expected;
      summary.fees += row.reconciliation.fee;
      summary.difference += row.reconciliation.difference;
    }
    if (row.status === "pendiente" && row.expected !== 0) summary.pending += 1;
    if (row.status === "diferencia" || row.status === "cambio") summary.withDifference += 1;
  }
  return {
    expected: round2(summary.expected),
    received: round2(summary.received),
    reconciledExpected: round2(summary.reconciledExpected),
    fees: round2(summary.fees),
    difference: round2(summary.difference),
    pending: summary.pending,
    withDifference: summary.withDifference,
  };
}
