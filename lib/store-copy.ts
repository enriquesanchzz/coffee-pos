// Nombres y descripciones estandarizados de la tienda en línea de Pata de
// Perro (scripts/estandarizar-textos-tienda.ts). Módulo puro: recibe lo que
// hay en la base y devuelve la propuesta, sin tocar nada.
//
// Regla de oro: NO inventar. Todo dato (medidas, materiales, cuidados,
// ingredientes, estado) sale del registro original: nombre, descripción,
// categoría y presentaciones. Lo que falta queda como [PENDIENTE_DATO] en
// la vista previa; al aplicar, por defecto esas líneas se omiten (solo se
// publica lo verificado). Las únicas frases fijas son avisos de seguridad
// genéricos (consulta veterinaria, precauciones de limpieza).

import { descriptionBlocks } from "./store-text";
import {
  classifySection,
  isSecondHand,
  normalizeText,
  parseSize,
  SIZED_SECTIONS,
  SIZES,
  type BaseSection,
  type Size,
} from "./store-taxonomy";

export const PENDING = "[PENDIENTE_DATO]";
export const NAME_MAX = 65;
export const DESCRIPTION_MAX = 1000;

// Marcas o siglas que se escriben en mayúsculas aunque el nombre venga
// gritado (se pueden agregar más con --marcas en el script).
export const DEFAULT_BRANDS = ["BARK", "KONG", "TPR", "CBD", "PVC", "EVA"];

export type CopyInput = {
  id: string;
  name: string;
  category: string;
  parentCategory?: string | null;
  description: string | null;
  variants: { name: string; size?: string | null }[];
};

export type CopyFlag =
  | "nombre_largo"
  | "revisar_mayusculas"
  | "datos_pendientes"
  | "texto_original_omitido"
  | "descripcion_larga"
  | "sin_seccion";

export type CopyProposal = {
  id: string;
  section: BaseSection | null;
  secondHand: boolean;
  name: { before: string; after: string };
  // Con [PENDIENTE_DATO] donde falta información (para revisar).
  descriptionPreview: string;
  // Lo que se escribiría: solo lo verificado, o con marcadores si se pide.
  description: { before: string | null; after: string | null };
  flags: CopyFlag[];
  // Bloques del texto original que no quedaron en la propuesta.
  omitted: string[];
};

// --- Nombre -------------------------------------------------------------------

const LEADING_FILLER =
  /^(?:(?:ideal\s+)?para\s+(?:tu|su|el|la)?\s*(?:perr(?:o|a|it[oa])s?|lomit[oa]s?|mascotas?|gat(?:o|a|it[oa])s?|pelud(?:o|a|it[oa])s?|mejor\s+amig[oa])\b\s*[:\-–—,]?\s*)+/i;
const INNER_FILLER = /\s+para\s+(?:tu|su)\s+(?:mascota|perr(?:o|a|it[oa])|lomit[oa]|pelud(?:o|a|it[oa]))\b/gi;

// Palabras que en español siempre llevan acento (sin ambigüedad), para
// devolverlo cuando un nombre venía sin acentos o en mayúsculas.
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
};

function restoreAccents(word: string): string {
  const fixed = ACCENTS[word.toLowerCase()];
  if (!fixed || word.toLowerCase() !== word) return word;
  return fixed;
}

function isSizeToken(word: string): boolean {
  return /^(XXS|XS|S|M|L|XL|XXL)$/i.test(word);
}

export function standardizeName(raw: string, sizes: readonly Size[] = [], brands: readonly string[] = DEFAULT_BRANDS): string {
  const brandSet = new Map(brands.map((b) => [normalizeText(b), b]));
  let name = raw
    .normalize("NFC")
    // Emojis y símbolos decorativos fuera; se conservan letras, números y
    // la puntuación que sí ayuda ("2 en 1", "(Talla XL)", "500 ml", "3/4").
    .replace(/[^\p{L}\p{N}\s().,'"\-/&+%°]/gu, " ")
    .replace(/_/g, " ")
    .replace(/([.,\-/&+])\1+/g, "$1")
    .replace(/\s+/g, " ")
    .trim();

  // Mayúsculas sostenidas: todo el nombre gritado → minúsculas (salvo
  // marcas y tallas); palabras sueltas gritadas de 5+ letras también.
  const letters = name.replace(/[^\p{L}]/gu, "");
  const upper = letters.replace(/[^\p{Lu}]/gu, "");
  const shouting = letters.length >= 6 && upper.length / letters.length > 0.6;
  name = name
    .split(/(\s+|[()/])/)
    .map((w) => {
      const key = normalizeText(w);
      if (brandSet.has(key)) return brandSet.get(key)!;
      // Tallas sueltas ("XL") se quedan como están: "m" o "l" también son metros o litros.
      if (isSizeToken(w)) return w;
      const wordLetters = w.replace(/[^\p{L}]/gu, "");
      const isUpperWord = wordLetters.length > 0 && wordLetters === wordLetters.toUpperCase();
      if (isUpperWord && (shouting || wordLetters.length >= 5)) return restoreAccents(w.toLowerCase());
      return restoreAccents(w);
    })
    .join("");

  name = name.replace(LEADING_FILLER, "").trim();
  // "Nuevo" suelto al final es relleno: la condición va en la descripción.
  name = name.replace(/[\s\-–—,]+(?:nuev[oa]|new)\s*$/i, "");
  // "talla xl" → "Talla XL".
  name = name.replace(/\btalla\s+(xxs|xs|s|m|l|xl|xxl)\b/gi, (_m, s: string) => `Talla ${s.toUpperCase()}`);
  // Talla única del producto que el nombre no dice: al final, entre paréntesis.
  if (sizes.length === 1 && !parseSize(name) && !/\btalla\b/i.test(name)) name = `${name} (Talla ${sizes[0]})`;
  if (name.length > NAME_MAX) name = name.replace(INNER_FILLER, "");
  name = name
    .replace(/\s+([),.])/g, "$1")
    .replace(/\(\s+/g, "(")
    .replace(/[\s\-–—,.:;/]+$/, "")
    .replace(/\s+/g, " ")
    .trim();
  return name.charAt(0).toUpperCase() + name.slice(1);
}

// --- Datos verificados del registro ----------------------------------------

type Facts = {
  measures: string[];
  garment: string[];
  contents: string[];
  materials: string[];
  care: string[];
  idealFor: string | null;
  estado: string | null;
  resistance: string | null;
  toyType: string[];
  toyExtras: string[];
  walkType: string[];
  fit: string[];
  purpose: string[];
  dosage: string | null;
  ingredients: string | null;
  surfaces: string[];
  formula: string[];
  precautions: string | null;
};

function firstMatch(text: string, re: RegExp): string | null {
  const m = re.exec(text);
  return m ? m[0] : null;
}

function cleanFragment(s: string): string {
  return s
    .replace(/\s+/g, " ")
    .replace(/^[\s:,\-–]+|[\s.;,]+$/g, "")
    .trim();
}

function unique(list: string[]): string[] {
  const seen = new Set<string>();
  return list.filter((x) => {
    const k = normalizeText(x);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

// Palabras clave → etiqueta canónica (se buscan sin acentos, al inicio de
// palabra).
const MATERIALS: [RegExp, string][] = [
  [/\bmemory foam\b|\bespuma viscoelastica\b/, "espuma viscoelástica (memory foam)"],
  [/\bespuma\b/, "espuma"],
  [/\balgodon\b/, "algodón"],
  [/\bpoliester\b/, "poliéster"],
  [/\bfelpa\b/, "felpa"],
  [/\bpolar\b/, "tela polar"],
  [/\bnylon\b|\bnailon\b/, "nylon"],
  [/\bneopreno\b/, "neopreno"],
  [/\bmezclilla\b/, "mezclilla"],
  [/\blana\b/, "lana"],
  [/\bpiel sintetica\b|\bcuero sintetico\b/, "piel sintética"],
  [/\bcuero\b/, "cuero"],
  [/\bcaucho\b/, "caucho"],
  [/\bhule\b/, "hule"],
  [/\blatex\b/, "látex"],
  [/\btpr\b/, "TPR"],
  [/\bsilic(?:on|ona)\b/, "silicón"],
  [/\bmadera\b/, "madera"],
  [/\bbambu\b/, "bambú"],
  [/\bacero inoxidable\b/, "acero inoxidable"],
  [/\bmicrofibra\b/, "microfibra"],
  [/\bterciopelo\b/, "terciopelo"],
  [/\bplush\b/, "plush"],
  [/\bcuerda de algodon\b/, "cuerda de algodón"],
];

const CARE: [RegExp, string][] = [
  [/funda (?:desmontable|removible|con cierre)/, "funda desmontable"],
  [/lavable en lavadora|lavar en lavadora|apta para lavadora/, "lavable en lavadora"],
  [/lavar a mano|lavado a mano/, "lavar a mano"],
  [/\blavable\b/, "lavable"],
  [/\bimpermeable\b/, "impermeable"],
  [/antiderrapante|antideslizante/, "base antiderrapante"],
  [/secar a la sombra/, "secar a la sombra"],
  [/no (?:usar|meter a la) secadora/, "no usar secadora"],
  [/no planchar/, "no planchar"],
  [/limpiar con (?:un )?pano humedo/, "limpiar con paño húmedo"],
];

const IDEAL_WORDS: [RegExp, string][] = [
  [/perros? (?:de raza )?grandes?|razas? grandes?/, "perros grandes"],
  [/perros? (?:de raza )?medianos?|razas? medianas?/, "perros medianos"],
  [/perros? (?:de raza )?pequenos?|razas? pequenas?|perros? chicos?/, "perros pequeños"],
  [/cachorros?/, "cachorros"],
  [/perros? senior|perros? mayores|perros? adultos? mayores/, "perros senior"],
  [/\bgatos?\b/, "gatos"],
];

// Sin repetir: "lavable" sobra si ya está "lavable en lavadora".
function collect(text: string, table: [RegExp, string][]): string[] {
  const found = unique(table.filter(([re]) => re.test(text)).map(([, label]) => label));
  return found.filter((x) => !found.some((y) => y !== x && normalizeText(y).includes(normalizeText(x))));
}

function extractFacts(input: CopyInput): Facts {
  const raw = [input.description ?? "", input.name, ...input.variants.map((v) => v.name)].join("\n");
  const t = normalizeText(raw);
  const descT = normalizeText(input.description ?? "");

  const measures = unique(
    [...raw.matchAll(/(\d+(?:[.,]\d+)?)\s*(?:x|×)\s*(\d+(?:[.,]\d+)?)(?:\s*(?:x|×)\s*(\d+(?:[.,]\d+)?))?\s*cm\b/gi)].map((m) =>
      [m[1], m[2], m[3]].filter(Boolean).join(" x ") + " cm"
    )
  );
  for (const m of raw.matchAll(/\b(largo|ancho|alto|altura|di[aá]metro)\s*:?\s*(\d+(?:[.,]\d+)?)\s*cm\b/gi)) {
    measures.push(`${m[1].toLowerCase()} ${m[2]} cm`);
  }
  const garment = unique(
    [...raw.matchAll(/\b(pecho|lomo|espalda|cuello|largo de espalda)\s*:?\s*(?:de\s*)?(\d+(?:[.,]\d+)?(?:\s*[-–a]\s*\d+(?:[.,]\d+)?)?)\s*cm\b/gi)].map(
      (m) => `${m[1].charAt(0).toUpperCase()}${m[1].slice(1).toLowerCase()} ${m[2].replace(/\s+/g, "")} cm`
    )
  );
  const contents = unique(
    [...raw.matchAll(/\b(\d+(?:[.,]\d+)?)\s*(ml|l|lt|litros?|g|gr|kg|oz|piezas|pzas|unidades|premios|tabletas|sobres)\b/gi)].map(
      (m) => `${m[1]} ${m[2].toLowerCase().replace(/^gr$/, "g").replace(/^lt$/, "l").replace(/^pzas$/, "piezas")}`
    )
  );

  const idealMatch = /ideal (?:para|en)\s*:?\s*([^.\n]{3,90})/i.exec(input.description ?? "");
  const estadoMatch =
    /(?:excelente|muy buen|buen|regular)\s+estado\b[^.\n]{0,60}|\bcomo\s+nuev[oa]\b|\bsin\s+uso\b|\bcon\s+(?:leves\s+|ligeros\s+|pequeños\s+)?detalles?\b[^.\n]{0,60}/i.exec(
      input.description ?? ""
    );
  const ingredientsMatch = /ingredientes\s*:\s*([^\n]{3,200})/i.exec(input.description ?? "");
  const precautionMatch = /(precauci[oó]n(?:es)?|advertencia)\s*:\s*([^\n]{3,200})/i.exec(input.description ?? "");
  const dosageMatch =
    /\b(?:dar|ofrecer|administrar|usar|aplicar)\b[^.\n]{0,80}(?:al d[ií]a|por d[ií]a|diari[oa]s?|diariamente|a la semana|por semana)\b[^.\n]{0,40}/i.exec(
      input.description ?? ""
    );

  return {
    measures: unique(measures),
    garment,
    contents,
    materials: collect(t, MATERIALS),
    care: collect(descT, CARE),
    idealFor: idealMatch ? cleanFragment(idealMatch[1]) : collect(descT, IDEAL_WORDS).join(", ") || null,
    estado: estadoMatch ? cleanFragment(estadoMatch[0]).toLowerCase() : null,
    resistance: firstMatch(
      descT,
      /alta resistencia|super resistente|muy resistente|resistente|mordedores? (?:fuertes|intensos)|masticadores? (?:fuertes|intensos)|juego suave|uso moderado|mordida suave/
    ),
    toyType: collect(t, [
      [/peluche/, "peluche"],
      [/dispensador/, "dispensador de premios"],
      [/mordedera|mordedor/, "mordedera"],
      [/pelota/, "pelota"],
      [/\bcuerda\b/, "cuerda"],
      [/interactivo|rompecabezas|olfativo/, "interactivo"],
    ]),
    toyExtras: collect(t, [
      [/chirri|squeak|sonido|rechin/, "con chirriador"],
      [/2 en 1|dos en uno/, "2 en 1"],
      [/flota/, "flota en el agua"],
    ]),
    walkType: collect(t, [
      [/\barnes\b|pechera/, "arnés"],
      [/\bcorrea\b/, "correa"],
      [/\bcollar\b/, "collar"],
      [/\bplaca\b/, "placa de identificación"],
      [/reflejante|reflectante/, "reflejante"],
      [/acolchad/, "acolchado"],
    ]),
    fit: collect(t, [
      [/ajustable/, "ajustable"],
      [/liberacion rapida|broche rapido/, "broche de liberación rápida"],
      [/retractil/, "retráctil"],
    ]),
    purpose: collect(t, [
      [/\bpremios?\b|snack/, "premio"],
      [/higiene bucal|dental|sarro|aliento/, "higiene bucal"],
      [/relajante|calma|ansiedad|estres/, "ayuda a relajar"],
      [/articulac/, "cuidado de articulaciones"],
      [/piel|pelaje/, "cuidado de piel y pelaje"],
      [/shampoo|champu|bano/, "baño"],
    ]),
    dosage: dosageMatch ? cleanFragment(dosageMatch[0]) : null,
    ingredients: ingredientsMatch ? cleanFragment(ingredientsMatch[1]) : null,
    surfaces: collect(t, [
      [/\bpisos?\b/, "pisos"],
      [/alfombras?/, "alfombras"],
      [/tapetes?/, "tapetes"],
      [/muebles|sillones?|sofas?/, "muebles"],
      [/telas?|tapiceria/, "telas"],
      [/\bcamas?\b/, "camas"],
      [/areneros?/, "areneros"],
      [/jaulas?|transportadoras?|kennels?/, "jaulas y transportadoras"],
      [/superficies lavables/, "superficies lavables"],
    ]),
    formula: collect(t, [
      [/enzimatic/, "enzimática"],
      [/biodegradable/, "biodegradable"],
      [/sin cloro/, "sin cloro"],
      [/a base de agua/, "a base de agua"],
      [/sin aroma|sin perfume/, "sin aroma"],
      [/pet friendly|segur[oa] para mascotas/, "segura para mascotas"],
    ]),
    // Sin el aviso fijo que agrega este módulo (al volver a correrlo).
    precautions: precautionMatch ? cleanFragment(precautionMatch[2].replace(CLEANING_NOTE, "")) || null : null,
  };
}

// --- Descripción -------------------------------------------------------------

// Encabezados que genera este módulo (al volver a correrlo, no se toman
// como texto libre del gancho).
const OWN_HEADINGS = new Set(
  [
    "Talla",
    "Medidas",
    "Tamaño",
    "Presentación",
    "Materiales",
    "Relleno y soporte",
    "Ingredientes",
    "Fórmula",
    "Cuidado",
    "Uso",
    "Tipo",
    "Resistencia",
    "Talla y ajuste",
    "Para qué sirve",
    "Superficies",
    "Precauciones",
    "Ideal para",
    "Condición",
  ].map(normalizeText)
);

const VET_NOTE = "Consulta a tu veterinario si tu perro tiene alguna condición de salud o dieta especial.";
const CLEANING_NOTE = "Mantén el producto fuera del alcance de las mascotas y deja secar antes de que vuelvan a la zona.";

function listEs(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} y ${items[items.length - 1]}`;
}

function sizesText(sizes: readonly Size[], bare = false): string | null {
  if (sizes.length === 0) return null;
  if (bare) return listEs([...sizes]);
  return sizes.length === 1 ? `Talla ${sizes[0]}` : `Tallas ${listEs([...sizes])}`;
}

function capital(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// Oraciones que solo dicen un dato que ya va en las viñetas (medidas,
// materiales, cuidado, estado…): no se repiten en el gancho.
function isFactSentence(sentence: string): boolean {
  const t = normalizeText(sentence);
  return (
    /^(medidas?|talla|tallas|material(es)?|hecho de|hecha de|fabricad|relleno|funda|lavable|lavar|ingredientes|contenido|presentacion|ideal (para|en)|pecho|lomo|cuello|base|espuma|precaucion|advertencia|formula|en (excelente|muy buen|buen|regular) estado|como nuev|sin uso|dar|ofrecer|administrar|uso)\b/.test(
      t
    ) || /^\d+(?:[.,]\d+)?\s*(?:x|×)\s*\d+/.test(t)
  );
}

// Gancho: las primeras 1–2 oraciones de texto libre de la descripción.
function hookFrom(description: string | null): { hook: string | null; used: number; blocks: { heading: string | null; body: string }[] } {
  const blocks = description ? descriptionBlocks(description) : [];
  const sentences: string[] = [];
  let used = 0;
  for (const b of blocks) {
    if (b.heading) break;
    for (const raw of b.body.split(/(?<=[.!?…])\s+/)) {
      const s = raw.trim().replace(/([!?¡¿])\1+/g, "$1");
      if (!s || isFactSentence(s)) continue;
      if (sentences.length < 2 && sentences.join(" ").length + s.length <= 240) sentences.push(s);
    }
    used++;
    if (sentences.length >= 2) break;
  }
  const hook = sentences.join(" ").trim();
  return { hook: hook ? (/[.!?…]$/.test(hook) ? hook : `${hook}.`) : null, used, blocks };
}

type Line = [label: string, value: string | null];

function sectionLines(section: BaseSection | null, f: Facts, sizes: readonly Size[]): Line[] {
  const join = (xs: (string | null | undefined)[]) => {
    const v = xs.filter(Boolean).join(" · ");
    return v ? capital(v) : null;
  };
  const measuresAndSize = join([sizesText(sizes), f.measures.length ? `Medidas aprox.: ${f.measures.join(" / ")}` : null]);
  switch (section) {
    case "ropa":
      return [
        ["Talla", join([sizesText(sizes, true), f.garment.join(", ") || null, f.measures.length ? `medidas aprox.: ${f.measures.join(" / ")}` : null])],
        ["Materiales", f.materials.length ? capital(listEs(f.materials)) : null],
        ["Cuidado", f.care.length ? capital(listEs(f.care)) : null],
        ["Ideal para", f.idealFor ? capital(f.idealFor) : null],
      ];
    case "juguetes":
      return [
        ["Tipo", join([f.toyType.length ? listEs(f.toyType) : null, f.toyExtras.join(", ") || null])],
        ["Resistencia", f.resistance ? capital(f.resistance) : null],
        ["Materiales", f.materials.length ? capital(listEs(f.materials)) : null],
        ["Ideal para", f.idealFor ? capital(f.idealFor) : join([f.measures.length ? `Medidas aprox.: ${f.measures.join(" / ")}` : null])],
      ];
    case "camas":
      return [
        ["Medidas", measuresAndSize],
        ["Relleno y soporte", f.materials.length ? capital(listEs(f.materials)) : null],
        ["Cuidado", f.care.length ? capital(listEs(f.care)) : null],
        ["Ideal para", f.idealFor ? capital(f.idealFor) : null],
      ];
    case "paseo":
      return [
        ["Tipo", f.walkType.length ? capital(listEs(f.walkType)) : null],
        ["Talla y ajuste", join([sizesText(sizes, true), f.fit.length ? listEs(f.fit) : null, f.measures.length ? `medidas aprox.: ${f.measures.join(" / ")}` : null])],
        ["Materiales", f.materials.length ? capital(listEs(f.materials)) : null],
        ["Ideal para", f.idealFor ? capital(f.idealFor) : null],
      ];
    case "bienestar":
      return [
        ["Para qué sirve", join(f.purpose)],
        ["Presentación", join([f.contents.join(", ") || null, sizesText(sizes)])],
        ["Ingredientes", f.ingredients ?? (f.materials.length ? capital(listEs(f.materials)) : null)],
        // El aviso veterinario es fijo; el modo de uso, solo si viene en el registro.
        ["Uso", `${f.dosage ? `${capital(f.dosage)}. ` : `${PENDING}. `}${VET_NOTE}`],
      ];
    case "limpieza":
      return [
        ["Presentación", f.contents.length ? f.contents.join(", ") : null],
        ["Superficies", f.surfaces.length ? capital(listEs(f.surfaces)) : null],
        ["Fórmula", f.formula.length ? capital(listEs(f.formula)) : null],
        [
          "Precauciones",
          // El aviso fijo no se repite si ya venía (al volver a correrlo).
          f.precautions ? `${capital(f.precautions)}${/[.!]$/.test(f.precautions) ? "" : "."} ${CLEANING_NOTE}` : CLEANING_NOTE,
        ],
      ];
    default:
      return [
        ["Medidas", join([measuresAndSize, f.contents.join(", ") || null])],
        ["Materiales", f.materials.length ? capital(listEs(f.materials)) : null],
        ["Cuidado", f.care.length ? capital(listEs(f.care)) : null],
        ["Ideal para", f.idealFor ? capital(f.idealFor) : null],
      ];
  }
}

export function productSizesFor(input: CopyInput, section: BaseSection | null): Size[] {
  if (section === null || !SIZED_SECTIONS.includes(section)) return [];
  return SIZES.filter((s) => input.variants.some((v) => parseSize(v.size, v.name) === s));
}

export function proposeCopy(
  input: CopyInput,
  { brands = DEFAULT_BRANDS, keepPending = false }: { brands?: readonly string[]; keepPending?: boolean } = {}
): CopyProposal {
  const section = classifySection({ category: input.category, parentCategory: input.parentCategory, name: input.name });
  const secondHand = isSecondHand(input.category, input.parentCategory, input.name);
  const sizes = productSizesFor(input, section);
  const facts = extractFacts(input);
  const flags: CopyFlag[] = [];

  const name = standardizeName(input.name, sizes, brands);
  if (name.length > NAME_MAX) flags.push("nombre_largo");
  // Venía en mayúsculas: nombres propios y marcas quedaron en minúsculas.
  const letters = input.name.replace(/[^\p{L}]/gu, "");
  if (letters.length >= 6 && letters.replace(/[^\p{Lu}]/gu, "").length / letters.length > 0.6) flags.push("revisar_mayusculas");
  if (section === null) flags.push("sin_seccion");

  const { hook, used, blocks } = hookFrom(input.description);
  const lines: Line[] = sectionLines(section, facts, sizes);
  if (secondHand) {
    lines.push(["Condición", `Segunda mano · pieza única. Estado: ${facts.estado ? facts.estado : PENDING}`]);
  } else if (section === "ropa") {
    lines.push(["Condición", "Nuevo"]);
  }

  const previewLines = [hook ?? PENDING, ...lines.slice(0, 5).map(([label, value]) => `${label}: ${value ?? PENDING}`)];
  const preview = previewLines.join("\n");
  if (preview.includes(PENDING)) flags.push("datos_pendientes");

  // Lo verificado: sin líneas vacías y sin fragmentos pendientes.
  const finalLines = keepPending
    ? previewLines
    : previewLines
        .map((l) =>
          l
            .replace(/\s*Estado: \[PENDIENTE_DATO\]/, "")
            .replace(/\[PENDIENTE_DATO\]\.\s*/, "")
            .trim()
        )
        .filter((l) => l && !l.includes(PENDING) && !/^[^:]+:\s*$/.test(l));
  // Si no quedó nada verificado, se deja la descripción como estaba.
  let after = finalLines.length > 0 ? finalLines.join("\n") : input.description;
  if (after && after.length > DESCRIPTION_MAX) {
    flags.push("descripcion_larga");
    after = input.description;
  }

  // Texto original que no se llevó: bloques después del gancho que no son
  // encabezados propios (para revisarlos a mano).
  const omitted = blocks
    .slice(used)
    .filter((b) => !(b.heading && OWN_HEADINGS.has(normalizeText(b.heading))))
    .map((b) => (b.heading ? `${b.heading}: ${b.body}` : b.body));
  if (omitted.length > 0) flags.push("texto_original_omitido");

  return {
    id: input.id,
    section,
    secondHand,
    name: { before: input.name, after: name },
    descriptionPreview: preview,
    description: { before: input.description, after: after?.trim() ? after : null },
    flags,
    omitted,
  };
}
