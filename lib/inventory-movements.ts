import type { MovementType } from "@prisma/client";

// Nombre de un movimiento en "Últimos movimientos". Las anulaciones,
// devoluciones y correcciones se guardan como VENTA y se distinguen por su
// nota (ver actions/pos.ts).
const LABELS: Record<MovementType, string> = {
  VENTA: "Venta",
  COMPRA: "Entrada",
  TRANSFERENCIA_ENTRADA: "Transferencia recibida",
  TRANSFERENCIA_SALIDA: "Transferencia enviada",
  MERMA: "Merma",
  AJUSTE_MANUAL: "Ajuste",
  MUESTRA_GRATIS: "Muestra gratis",
  CONTEO_FISICO_AJUSTE: "Conteo físico",
};

const SALE_NOTES: [string, string][] = [
  ["Anulación venta", "Venta anulada"],
  ["Devolución venta", "Devolución"],
  ["Corrección cuenta", "Corrección de cuenta"],
];

export function movementLabel(type: MovementType, notes: string | null): { label: string; detail: string | null } {
  if (type === "VENTA") {
    const match = SALE_NOTES.find(([prefix]) => notes?.startsWith(prefix));
    return { label: match?.[1] ?? LABELS.VENTA, detail: null };
  }
  // Solo el motivo de un ajuste lo escribió una persona; las demás notas
  // llevan el id del registro.
  return { label: LABELS[type], detail: type === "AJUSTE_MANUAL" ? notes?.trim() || null : null };
}
