// Ficha de la tienda en línea (Fase 3): lo que se ve arriba de la
// descripción de un producto — talla, medidas, peso, razas y estado (ropa);
// nivel de mordida y puntos clave (juguetes y accesorios) — y la Guía de
// tallas de Configuración → Sitio web. Módulo puro (cliente y servidor).
// Ningún dato del negocio vive aquí (Regla 0): todo sale del producto o de
// la configuración; si falta, esa línea no se muestra.

export const ITEM_CONDITIONS = [
  { value: "LIKE_NEW", label: "Como nueva" },
  { value: "VERY_GOOD", label: "Muy buena" },
  { value: "GOOD", label: "Buena" },
] as const;
export type ItemConditionValue = (typeof ITEM_CONDITIONS)[number]["value"];

export const CHEW_LEVELS = [
  { value: "SOFT", label: "Suave", hint: "Para morder con calma o cachorros" },
  { value: "MODERATE", label: "Moderada", hint: "Para la mayoría de los perros" },
  { value: "STRONG", label: "Fuerte", hint: "Para mordelones intensos" },
] as const;
export type ChewLevelValue = (typeof CHEW_LEVELS)[number]["value"];

// Frase de la portada (Product.tagline).
export const DESCRIPTION_LENGTH = 3000;
export const TAGLINE_LENGTH = 40;
export const KEY_POINTS_MAX = 4;
export const KEY_POINT_LENGTH = 120;
export const BREEDS_MAX = 6;
export const BREED_LENGTH = 40;
export const CONDITION_NOTE_LENGTH = 200;

export function conditionLabel(value: string | null | undefined): string | null {
  return ITEM_CONDITIONS.find((c) => c.value === value)?.label ?? null;
}

export function chewLevelLabel(value: string | null | undefined): string | null {
  return CHEW_LEVELS.find((c) => c.value === value)?.label ?? null;
}

// Listas cortas capturadas una por renglón (puntos clave) o separadas por
// coma (razas): sin vacíos, sin repetidos, con tope de cantidad y largo.
export function cleanList(items: readonly string[], max: number, maxLength: number): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    const item = raw.replace(/\s+/g, " ").replace(/^[\s•·\-–*]+/, "").trim().slice(0, maxLength).trim();
    const key = item.toLowerCase();
    if (!item || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
    if (out.length === max) break;
  }
  return out;
}

// --- Medidas -----------------------------------------------------------------

export type GarmentMeasures = {
  neckCm: number | null;
  chestCm: number | null;
  backCm: number | null;
  weightMinKg: number | null;
  weightMaxKg: number | null;
};

const num = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

// "Cuello 28 cm · Pecho 40 cm · Lomo 30 cm" (solo las que tiene).
export function measuresLabel(m: GarmentMeasures): string | null {
  const parts = [
    m.neckCm !== null ? `Cuello ${num(m.neckCm)} cm` : null,
    m.chestCm !== null ? `Pecho ${num(m.chestCm)} cm` : null,
    m.backCm !== null ? `Lomo ${num(m.backCm)} cm` : null,
  ].filter((p): p is string => p !== null);
  return parts.length ? parts.join(" · ") : null;
}

// "3 a 5 kg", "hasta 5 kg", "desde 3 kg".
export function weightLabel(m: GarmentMeasures): string | null {
  const { weightMinKg: min, weightMaxKg: max } = m;
  if (min !== null && max !== null) return min === max ? `${num(min)} kg` : `${num(min)} a ${num(max)} kg`;
  if (max !== null) return `Hasta ${num(max)} kg`;
  if (min !== null) return `Desde ${num(min)} kg`;
  return null;
}

// Valida una medida capturada en Productos: vacío = null; número > 0 y
// razonable para ropa de perro (cm) o peso (kg).
export function parseMeasure(raw: string | number | null | undefined, label: string, max: number): number | null {
  if (raw === null || raw === undefined) return null;
  const text = String(raw).trim().replace(",", ".");
  if (text === "") return null;
  const value = Number(text);
  if (!Number.isFinite(value) || value <= 0 || value > max) throw new Error(`${label}: escribe un número entre 0 y ${max}.`);
  return Math.round(value * 10) / 10;
}

export function validateWeights(min: number | null, max: number | null) {
  if (min !== null && max !== null && min > max) throw new Error("El peso mínimo no puede ser mayor que el máximo.");
}

// --- Guía de tallas ----------------------------------------------------------

// Una fila de la tabla editable (Configuración → Sitio web). Texto libre
// para que se pueda escribir "28–32" o "3 a 5".
export type SizeGuideRow = { size: string; neck: string; chest: string; back: string; weight: string };
export const SIZE_GUIDE_COLUMNS = [
  { key: "size", label: "Talla" },
  { key: "neck", label: "Cuello (cm)" },
  { key: "chest", label: "Pecho (cm)" },
  { key: "back", label: "Lomo (cm)" },
  { key: "weight", label: "Peso (kg)" },
] as const satisfies readonly { key: keyof SizeGuideRow; label: string }[];
export const SIZE_GUIDE_MAX_ROWS = 20;
const CELL_LENGTH = 20;

// Lo guardado (JSON) → filas limpias; ignora lo que no tenga forma de fila
// y las filas sin talla. Sirve igual para leer de la base y para validar
// lo que llega del formulario.
export function parseSizeGuide(raw: unknown): SizeGuideRow[] {
  if (!Array.isArray(raw)) return [];
  const rows: SizeGuideRow[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const cell = (k: keyof SizeGuideRow) => {
      const v = (item as Record<string, unknown>)[k];
      return typeof v === "string" || typeof v === "number" ? String(v).replace(/\s+/g, " ").trim().slice(0, CELL_LENGTH) : "";
    };
    const row = { size: cell("size"), neck: cell("neck"), chest: cell("chest"), back: cell("back"), weight: cell("weight") };
    if (!row.size) continue;
    rows.push(row);
    if (rows.length === SIZE_GUIDE_MAX_ROWS) break;
  }
  return rows;
}

// --- Tarjeta y precios -------------------------------------------------------

type CardInput = {
  secondHand: boolean;
  variants: { available: number }[];
};

// "Pieza única": de segunda mano, una sola presentación y una sola pieza
// disponible (si ya no hay, la tarjeta dice Agotado).
export function isUniquePiece(product: CardInput): boolean {
  return product.secondHand && product.variants.length === 1 && product.variants[0].available === 1;
}

// Precio con centavos (ej. $228.81): la tienda lo muestra tal cual se cobra;
// Productos avisa y propone redondearlo.
export function hasCents(price: number): boolean {
  return Math.round(price * 100) % 100 !== 0;
}
