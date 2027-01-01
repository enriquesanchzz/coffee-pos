// Efectivo del POS: sugerencias de "Paga con" y conteo por billetes y
// monedas del corte de caja (rediseño UX del POS, fase 3).

// Billetes con que se suele pagar; el de $20 no se sugiere (casi nadie
// completa con varios de $20 y llenaría la fila de opciones).
const SUGGESTION_BILLS = [50, 100, 200, 500, 1000];

// Montos redondos con que el cliente probablemente paga: el siguiente
// múltiplo de cada billete por encima del total, sin repetir, de menor a
// mayor. Igual al total no se sugiere (para eso está "Exacto").
// Ej. $98 → $100, $200, $500; $149 → $150, $200, $500.
export function suggestedCashAmounts(total: number, max = 3): number[] {
  if (!(total > 0)) return [];
  const cents = Math.round(total * 100);
  const amounts = new Set<number>();
  for (const bill of SUGGESTION_BILLS) {
    const billCents = bill * 100;
    const next = Math.ceil(cents / billCents) * billCents;
    if (next > cents) amounts.add(next / 100);
  }
  return [...amounts].sort((a, b) => a - b).slice(0, max);
}

export type Denomination = { value: number; kind: "billete" | "moneda" };

// Billetes y monedas de México en circulación (la moneda de $20 se cuenta
// junto con el billete de $20).
export const DENOMINATIONS: Denomination[] = [
  { value: 1000, kind: "billete" },
  { value: 500, kind: "billete" },
  { value: 200, kind: "billete" },
  { value: 100, kind: "billete" },
  { value: 50, kind: "billete" },
  { value: 20, kind: "billete" },
  { value: 10, kind: "moneda" },
  { value: 5, kind: "moneda" },
  { value: 2, kind: "moneda" },
  { value: 1, kind: "moneda" },
  { value: 0.5, kind: "moneda" },
];

// Piezas capturadas por denominación (texto del input) → total en pesos.
// Vacío o inválido cuenta como 0; las piezas se truncan a enteros ≥ 0.
export function countedCashTotal(pieces: Record<string, string>): number {
  let cents = 0;
  for (const d of DENOMINATIONS) {
    const n = Math.floor(Number(pieces[String(d.value)] ?? ""));
    if (Number.isFinite(n) && n > 0) cents += n * Math.round(d.value * 100);
  }
  return cents / 100;
}

// Horas a partir de las cuales el corte avisa que el turno ya es largo.
export function isLongShift(hoursOpen: number, warnHours: number): boolean {
  return warnHours > 0 && hoursOpen >= warnHours;
}

// "26 horas", "14 días": cuánto lleva abierta la caja.
export function openForText(hoursOpen: number): string {
  return hoursOpen >= 48 ? `${Math.floor(hoursOpen / 24)} días` : `${hoursOpen} ${hoursOpen === 1 ? "hora" : "horas"}`;
}
