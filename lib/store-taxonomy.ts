// Condición y tallas de la tienda en línea de Pata de Perro. Las categorías
// y subcategorías de la tienda son las de Productos (sin listas fijas en el
// código); aquí solo se reconoce si algo es de segunda mano y se
// normalizan y ordenan las tallas.
//
// Módulo puro (sin servidor): lo usan el catálogo en el navegador y las
// pruebas.

// Minúsculas y sin acentos, para comparar "Suéter" con "sueter".
export function normalizeText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

// Segunda mano: lo dice la categoría, su categoría padre o el producto.
export function isSecondHand(...texts: (string | null | undefined)[]): boolean {
  return texts.some((t) => !!t && /segunda\s+mano|seminuev|usad[oa]s?\b/i.test(normalizeText(t)));
}

// --- Tallas -------------------------------------------------------------------

// Tallas de letra en orden; las de número (2, 3, 8…) van antes, de menor a
// mayor, y lo que no se reconozca, al final.
export const LETTER_SIZES = ["XXS", "XS", "S", "M", "L", "XL", "XXL"] as const;

const SIZE_ALIASES: Record<string, string> = {
  xxs: "XXS",
  xs: "XS",
  "extra chica": "XS",
  "extra chico": "XS",
  xch: "XS",
  s: "S",
  ch: "S",
  chica: "S",
  chico: "S",
  pequena: "S",
  pequeno: "S",
  m: "M",
  med: "M",
  mediana: "M",
  mediano: "M",
  l: "L",
  g: "L",
  grande: "L",
  xl: "XL",
  xg: "XL",
  "extra grande": "XL",
  xxl: "XXL",
};

// Talla del campo Talla de la variante: "M", "talla l", "Mediana",
// "Extra grande" → letra; "3" o "Talla 03" → "3". null si está vacío. Otro
// texto se respeta (recortado).
export function normalizeSize(raw: string | null | undefined): string | null {
  const original = raw?.trim();
  if (!original) return null;
  const text = normalizeText(original)
    .replace(/^tallas?\s+/, "")
    .replace(/\s+/g, " ")
    .trim();
  if (/^\d{1,2}$/.test(text)) return String(Number(text));
  return SIZE_ALIASES[text] ?? original.slice(0, 12);
}

const byName = new Intl.Collator("es-MX", { sensitivity: "base", numeric: true });

export function compareSizes(a: string, b: string): number {
  const rank = (s: string): [number, number] => {
    if (/^\d+$/.test(s)) return [0, Number(s)];
    const letter = (LETTER_SIZES as readonly string[]).indexOf(s.toUpperCase());
    return letter >= 0 ? [1, letter] : [2, 0];
  };
  const [ga, va] = rank(a);
  const [gb, vb] = rank(b);
  return ga !== gb ? ga - gb : va !== vb ? va - vb : byName.compare(a, b);
}

// "Talla M" o "Tallas S–L" (en orden).
export function sizesLabel(sizes: readonly string[]): string | null {
  const sorted = [...new Set(sizes)].sort(compareSizes);
  if (sorted.length === 0) return null;
  if (sorted.length === 1) return `Talla ${sorted[0]}`;
  return `Tallas ${sorted[0]}–${sorted[sorted.length - 1]}`;
}
