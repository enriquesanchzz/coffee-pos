// Límite del campo "Ubicación en almacén" (formulario y servidor).
export const STORAGE_LOCATION_MAX = 60;

// Número de lote de una entrada (perecederos): sin espacios de sobra; vacío = sin lote.
export const LOT_NUMBER_MAX = 40;
export function cleanLotNumber(value: string | null | undefined): string | null {
  const lot = value?.replace(/\s+/g, " ").trim() ?? "";
  if (!lot) return null;
  if (lot.length > LOT_NUMBER_MAX) throw new Error(`El número de lote puede tener hasta ${LOT_NUMBER_MAX} caracteres.`);
  return lot;
}
