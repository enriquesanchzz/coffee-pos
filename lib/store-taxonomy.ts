// Taxonomía de la tienda en línea de Pata de Perro (patadeperro.club/tienda).
//
// Las categorías del sistema (Productos → Categorías) son libres: la tienda
// las acomoda en 8 secciones fijas, de una palabra para que el chip no se
// parta en dos líneas en el celular. Se decide por palabras clave en este
// orden: nombre de la categoría, de su categoría padre y del producto (la
// primera que reconozca gana). Así "Ropa de segunda mano" cae en Ropa y un
// "Arnés acolchado" dentro de "Accesorios" cae en Paseo, sin configurar
// nada. Lo que no se reconoce solo aparece en Todo.
//
// Módulo puro (sin servidor): lo usan el catálogo en el navegador y las
// pruebas.

export const STORE_SECTIONS = [
  { slug: "ropa", label: "Ropa" },
  { slug: "juguetes", label: "Juguetes" },
  { slug: "camas", label: "Camas" },
  { slug: "paseo", label: "Paseo" },
  { slug: "bienestar", label: "Bienestar" },
  { slug: "limpieza", label: "Limpieza" },
  { slug: "ofertas", label: "Ofertas" },
] as const;
export type SectionSlug = (typeof STORE_SECTIONS)[number]["slug"];
// Sección de producto (Ofertas va aparte: se suma a la sección del producto).
export type BaseSection = Exclude<SectionSlug, "ofertas">;

export const ALL_SECTION_LABEL = "Todo";

export function sectionLabel(slug: SectionSlug): string {
  return STORE_SECTIONS.find((s) => s.slug === slug)!.label;
}

export function isSectionSlug(value: unknown): value is SectionSlug {
  return typeof value === "string" && STORE_SECTIONS.some((s) => s.slug === value);
}

// Minúsculas y sin acentos, para comparar "Suéter" con "sueter".
export function normalizeText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

// Raíces que se buscan al inicio de una palabra ("cama" encuentra "Camas"
// pero no "Camisa"). Limpieza va primero: "tapete sanitario" o "cuidado
// de superficies" son de limpieza, no de Camas o Bienestar.
const SECTION_KEYWORDS: [BaseSection, string[]][] = [
  ["limpieza", ["limpi", "olor", "sanitiz", "sanitari", "desinfect", "enzimat", "quitaman", "superficie", "aromatizante"]],
  [
    "ropa",
    ["ropa", "camis", "playera", "sudadera", "vestido", "sueter", "prenda", "chamarra", "abrigo", "impermeable", "pijama", "bandana", "disfraz", "chaleco", "hoodie"],
  ],
  ["juguetes", ["juguet", "peluche", "dispensador", "mordedera", "mordedor", "juego", "pelota", "kong", "rascador", "interactivo"]],
  ["camas", ["cama", "tapete", "colchon", "cojin", "cobija", "manta", "nido", "descanso"]],
  ["paseo", ["paseo", "arnes", "collar", "correa", "pechera", "placa", "transportadora", "bolsas para desecho", "dispensador de bolsas"]],
  [
    "bienestar",
    ["bienestar", "higiene", "dental", "cepillo de dientes", "premio", "snack", "calma", "relajante", "cuidado", "vitamina", "suplemento", "shampoo", "champu", "acondicionador"],
  ],
];
// "Dispensador de bolsas" es de paseo aunque "dispensador" (de premios)
// sea de juguetes: las frases largas se revisan antes que las raíces.
const PHRASES = SECTION_KEYWORDS.flatMap(([section, words]) =>
  words.filter((w) => w.includes(" ")).map((w) => [section, w] as const)
);

function wordStart(text: string, stem: string): boolean {
  return new RegExp(`(^|[^a-z0-9])${stem.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).test(text);
}

function sectionOfText(raw: string | null | undefined): BaseSection | null {
  if (!raw) return null;
  const text = normalizeText(raw);
  for (const [section, phrase] of PHRASES) if (wordStart(text, phrase)) return section;
  for (const [section, words] of SECTION_KEYWORDS) {
    if (words.some((w) => !w.includes(" ") && wordStart(text, w))) return section;
  }
  return null;
}

export function classifySection(source: { category: string; parentCategory?: string | null; name: string }): BaseSection | null {
  return sectionOfText(source.category) ?? sectionOfText(source.parentCategory) ?? sectionOfText(source.name);
}

const SALE_WORDS = ["oferta", "liquidacion", "remate", "promo", "ultimas piezas", "ultima pieza", "outlet", "descuento", "rebaja"];

// Ofertas: promociones, liquidaciones o últimas piezas, marcadas en el
// nombre de la categoría (ej. "Liquidación") o del producto.
export function isOnSale(...texts: (string | null | undefined)[]): boolean {
  return texts.some((t) => !!t && SALE_WORDS.some((w) => wordStart(normalizeText(t), w)));
}

export function isSecondHand(...texts: (string | null | undefined)[]): boolean {
  return texts.some((t) => !!t && /segunda\s+mano|seminuev|usad[oa]s?\b/i.test(normalizeText(t)));
}

// --- Tallas -------------------------------------------------------------------

export const SIZES = ["XS", "S", "M", "L", "XL"] as const;
export type Size = (typeof SIZES)[number];

// Solo estas secciones usan talla (juguetes y limpieza no, aunque una
// presentación diga "Grande").
export const SIZED_SECTIONS: readonly BaseSection[] = ["ropa", "camas", "paseo", "bienestar"];

const SIZE_ALIASES: Record<string, Size> = {
  xxs: "XS",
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
  xxl: "XL",
  xg: "XL",
  "extra grande": "XL",
};
const MULTI_WORD = Object.keys(SIZE_ALIASES).filter((k) => k.includes(" "));

// Talla de una presentación: el campo Talla de la variante o su nombre
// ("M", "Talla L", "Mediana / Azul", "Extra grande"). null si no hay.
export function parseSize(...texts: (string | null | undefined)[]): Size | null {
  for (const raw of texts) {
    if (!raw) continue;
    const text = normalizeText(raw).trim();
    for (const phrase of MULTI_WORD) if (wordStart(text, phrase)) return SIZE_ALIASES[phrase];
    for (const token of text.split(/[^a-z0-9]+/)) {
      if (token && SIZE_ALIASES[token]) return SIZE_ALIASES[token];
    }
  }
  return null;
}

// "Talla M" o "Tallas S–L" (en el orden XS…XL).
export function sizesLabel(sizes: readonly Size[]): string | null {
  const sorted = SIZES.filter((s) => sizes.includes(s));
  if (sorted.length === 0) return null;
  if (sorted.length === 1) return `Talla ${sorted[0]}`;
  return `Tallas ${sorted[0]}–${sorted[sorted.length - 1]}`;
}
