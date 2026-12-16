// Limpieza de nombres de la tienda en línea (scripts/limpiar-nombres-tienda.ts).
// Módulo puro: recibe lo que hay en la base y devuelve la propuesta, sin
// tocar nada. Adaptado del PR #106 a la Fase 3: la talla ya sale en la
// tarjeta y en la ficha (de cada variante), así que el nombre no la agrega;
// solo la escribe en su forma ("talla xl" → "Talla XL", "talla 03" →
// "Talla 3") y avisa si no coincide con la de la variante.
//
// No inventa: quita gritos, emojis, rellenos ("Para perro -") y devuelve
// acentos que no tienen duda. Lo demás lo marca para revisar a mano.

import { normalizeSize, normalizeText } from "./store-taxonomy";

export const NAME_MAX = 65;

// Marcas o siglas que se escriben en mayúsculas aunque el nombre venga
// gritado (se pueden agregar más con --marcas en el script).
export const DEFAULT_BRANDS = ["BARK", "KONG", "TPR", "CBD", "PVC", "EVA", "BPA"];

export type NameInput = {
  id: string;
  name: string;
  // Tallas de sus variantes activas, tal como están capturadas.
  sizes: (string | null)[];
};

export type NameFlag = "nombre_largo" | "revisar_mayusculas" | "nombre_repetido" | "talla_distinta";

export type NameProposal = { id: string; before: string; after: string; flags: NameFlag[] };

const LEADING_FILLER =
  /^(?:(?:ideal\s+)?para\s+(?:tu|su|el|la)?\s*(?:perr(?:o|a|it[oa])s?|lomit[oa]s?|mascotas?|gat(?:o|a|it[oa])s?|pelud(?:o|a|it[oa])s?|mejor\s+amig[oa])\b\s*[:\-–—,]?\s*)+/i;
const INNER_FILLER = /\s+para\s+(?:tu|su)\s+(?:mascota|perr(?:o|a|it[oa])|lomit[oa]|pelud(?:o|a|it[oa]))\b/gi;

// Palabras que en español siempre llevan acento (sin ambigüedad).
const ACCENTS: Record<string, string> = {
  ortopedica: "ortopédica",
  ortopedico: "ortopédico",
  sofa: "sofá",
  enzimatico: "enzimático",
  enzimatica: "enzimática",
  areas: "áreas",
  area: "área",
  arnes: "arnés",
  sueter: "suéter",
  sueteres: "suéteres",
  algodon: "algodón",
  poliester: "poliéster",
  cojin: "cojín",
  jabon: "jabón",
  champu: "champú",
  raton: "ratón",
  higienico: "higiénico",
  higienica: "higiénica",
  termico: "térmico",
  termica: "térmica",
  plastico: "plástico",
  electrico: "eléctrico",
  automatico: "automático",
  bambu: "bambú",
  pequeno: "pequeño",
  pequena: "pequeña",
  pequenos: "pequeños",
  pequenas: "pequeñas",
  bano: "baño",
  rapido: "rápido",
  rapida: "rápida",
  tunel: "túnel",
  retractil: "retráctil",
  navideno: "navideño",
  navidena: "navideña",
  satin: "satín",
};

function restoreAccents(word: string): string {
  const fixed = ACCENTS[word.toLowerCase()];
  if (!fixed || word.toLowerCase() !== word) return word;
  return fixed;
}

const SIZE_TOKEN = /^(XXS|XS|S|M|L|XL|XXL)$/i;
// "talla xl", "Talla 03", "TALLA m".
const SIZE_IN_NAME = /\btalla\s+(xxs|xs|s|m|l|xl|xxl|\d{1,2})\b/gi;

function isShouting(text: string): boolean {
  const letters = text.replace(/[^\p{L}]/gu, "");
  const upper = letters.replace(/[^\p{Lu}]/gu, "");
  return letters.length >= 6 && upper.length / letters.length > 0.6;
}

export function standardizeName(raw: string, brands: readonly string[] = DEFAULT_BRANDS): string {
  const brandSet = new Map(brands.map((b) => [normalizeText(b), b]));
  let name = raw
    .normalize("NFC")
    // Emojis y símbolos decorativos fuera; se conservan letras, números y
    // la puntuación que sí ayuda ("2 en 1", "(Talla XL)", "500 ml", "3/4").
    .replace(/[^\p{L}\p{N}\s().,'"\-–—·/&+%°]/gu, " ")
    .replace(/_/g, " ")
    .replace(/([.,\-/&+])\1+/g, "$1")
    .replace(/\s+/g, " ")
    .trim();

  // Mayúsculas sostenidas: todo el nombre gritado → minúsculas (salvo
  // marcas y tallas); palabras sueltas gritadas de 5+ letras también.
  const shouting = isShouting(name);
  name = name
    .split(/(\s+|[()/])/)
    .map((w) => {
      const key = normalizeText(w);
      if (brandSet.has(key)) return brandSet.get(key)!;
      // Tallas sueltas ("XL") se quedan: "m" o "l" también son metros o litros.
      if (SIZE_TOKEN.test(w)) return w;
      const letters = w.replace(/[^\p{L}]/gu, "");
      const upperWord = letters.length > 0 && letters === letters.toUpperCase();
      if (upperWord && (shouting || letters.length >= 5)) return restoreAccents(w.toLowerCase());
      return restoreAccents(w);
    })
    .join("");

  name = name.replace(LEADING_FILLER, "").trim();
  // "Nuevo" suelto al final es relleno: el estado va en la ficha.
  name = name.replace(/[\s\-–—,]+(?:nuev[oa]|new)\s*$/i, "");
  name = name.replace(SIZE_IN_NAME, (_m, s: string) => `Talla ${normalizeSize(s)?.toUpperCase()}`);
  if (name.length > NAME_MAX) name = name.replace(INNER_FILLER, "");
  name = name
    .replace(/\s+([),.])/g, "$1")
    .replace(/\(\s+/g, "(")
    .replace(/[\s\-–—,.:;/]+$/, "")
    .replace(/\s+/g, " ")
    .trim();
  return name.charAt(0).toUpperCase() + name.slice(1);
}

// Tallas que dice el nombre ("Talla 3" → ["3"]).
export function sizesInName(name: string): string[] {
  return [...name.matchAll(SIZE_IN_NAME)].map((m) => normalizeSize(m[1])!.toUpperCase());
}

export function proposeNames(products: NameInput[], brands: readonly string[] = DEFAULT_BRANDS): NameProposal[] {
  const proposals = products.map((p) => {
    const after = standardizeName(p.name, brands);
    const flags: NameFlag[] = [];
    if (after.length > NAME_MAX) flags.push("nombre_largo");
    if (isShouting(p.name)) flags.push("revisar_mayusculas");
    const variantSizes = [...new Set(p.sizes.map((s) => normalizeSize(s)?.toUpperCase()).filter((s): s is string => !!s))];
    const named = sizesInName(after);
    if (named.length > 0 && variantSizes.length > 0 && named.some((s) => !variantSizes.includes(s))) flags.push("talla_distinta");
    return { id: p.id, before: p.name, after, flags };
  });
  // Dos productos que se llamarían igual (p. ej. dos packs distintos): se
  // marcan para ponerles algo que los distinga; no se cambian solos.
  const count = new Map<string, number>();
  for (const p of proposals) count.set(normalizeText(p.after), (count.get(normalizeText(p.after)) ?? 0) + 1);
  for (const p of proposals) if ((count.get(normalizeText(p.after)) ?? 0) > 1) p.flags.push("nombre_repetido");
  return proposals;
}
