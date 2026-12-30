// Búsqueda tolerante para el mostrador (QA-013) y la tienda: sin acentos ni
// mayúsculas, y cada palabra de la consulta debe aparecer en alguno de los
// campos ("latte grande" encuentra "Latte" en la categoría "Café"...).
//
// Además (dic 2026) perdona la ortografía:
// - Suena igual: "kama" = "cama", "baso" = "vaso", "jugete" = "juguete",
//   "elado" = "helado", "sapato" = "zapato" (searchKey).
// - Plurales: "camas" encuentra "Cama para perro".
// - Inglés y sinónimos: "lemon" encuentra lo de limón, "dog" lo de perro
//   (SYNONYM_GROUPS).
// - Errores de dedo: con searchFilter/searchPredicate, si lo escrito no
//   encuentra nada, se acepta 1 letra de diferencia (2 en palabras de 7 o
//   más): "pelotta", "colar", "croqetas".
export function normalizeSearch(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
}

// Forma "como suena" de una palabra ya normalizada, para que las letras que
// en español suenan igual cuenten igual.
function phoneticWord(word: string): string {
  const w = word
    .replace(/ch/g, "§")
    .replace(/qu(?=[eiy])/g, "k")
    .replace(/gu(?=[eiy])/g, "g")
    .replace(/ll/g, "y")
    .replace(/h/g, "")
    .replace(/z/g, "s")
    .replace(/v/g, "b")
    .replace(/g(?=[eiy])/g, "j");
  let out = "";
  for (let i = 0; i < w.length; i++) {
    const ch = w[i];
    if (ch === "c") out += /[eiy]/.test(w[i + 1] ?? "") ? "s" : "k";
    else out += ch;
  }
  return out.replace(/([a-z§])\1+/g, "$1");
}

export function searchKey(value: string): string {
  return normalizeSearch(value)
    .split(/\s+/)
    .filter(Boolean)
    .map(phoneticWord)
    .join(" ");
}

// Cada grupo son palabras que significan lo mismo (ya sin acentos). Buscar
// cualquiera encuentra las demás.
const SYNONYM_GROUPS: string[][] = [
  // Sabores y comida
  ["limon", "lemon"],
  ["lima", "lime"],
  ["fresa", "strawberry", "strawberries"],
  ["vainilla", "vanilla"],
  ["chocolate", "choco", "cocoa", "cacao"],
  ["canela", "cinnamon"],
  ["caramelo", "caramel", "cajeta"],
  ["coco", "coconut"],
  ["menta", "mint", "hierbabuena"],
  ["naranja", "orange"],
  ["durazno", "peach", "melocoton"],
  ["manzana", "apple"],
  ["platano", "banana", "banano"],
  ["frambuesa", "raspberry"],
  ["zarzamora", "blackberry"],
  ["moras", "berry", "berries", "frutos rojos"],
  ["cereza", "cherry"],
  ["uva", "grape"],
  ["sandia", "watermelon"],
  ["pina", "pineapple"],
  ["miel", "honey"],
  ["avellana", "hazelnut"],
  ["almendra", "almond"],
  ["nuez", "walnut", "pecan"],
  ["cacahuate", "mani", "peanut"],
  ["maracuya", "passion"],
  ["jamaica", "hibiscus"],
  ["te", "tea"],
  ["cafe", "coffee"],
  ["leche", "milk"],
  ["crema", "cream"],
  ["hielo", "ice", "iced", "frappe"],
  ["frio", "fria", "cold"],
  ["caliente", "hot"],
  ["galleta", "cookie"],
  ["pastel", "cake", "pay", "pie"],
  ["pan", "bread"],
  ["queso", "cheese"],
  ["jamon", "ham"],
  ["pavo", "turkey"],
  ["pollo", "chicken"],
  ["res", "beef", "carne"],
  ["pescado", "fish"],
  ["cordero", "lamb"],
  ["huevo", "egg"],
  ["malteada", "milkshake", "shake"],
  ["licuado", "smoothie"],
  // Pet Shop
  ["perro", "perrito", "dog", "canino", "lomito"],
  ["gato", "gatito", "cat", "felino", "michi"],
  ["cachorro", "puppy"],
  ["cama", "bed", "colchoneta", "cojin"],
  ["correa", "leash", "trailla"],
  ["pechera", "arnes", "harness"],
  ["juguete", "toy"],
  ["pelota", "ball", "bola"],
  ["alimento", "croqueta", "food"],
  ["premio", "golosina", "snack", "treat"],
  ["plato", "bowl", "comedero", "tazon"],
  ["playera", "camiseta", "shirt", "tshirt", "remera"],
  ["sueter", "sudadera", "sweater", "hoodie"],
  ["chamarra", "jacket", "abrigo", "chaqueta"],
  ["impermeable", "raincoat"],
  ["shampoo", "champu"],
  ["cepillo", "brush", "peine"],
  ["hueso", "bone"],
  ["mordedera", "mordedor", "chew"],
  ["transportadora", "kennel", "carrier"],
  ["bolsa", "bag"],
  ["taza", "mug"],
  ["termo", "tumbler"],
  ["tarjeta", "card"],
  ["regalo", "gift"],
];

const SYNONYMS = new Map<string, string[]>();
for (const group of SYNONYM_GROUPS) {
  for (const word of group) {
    const others = group.filter((w) => w !== word);
    SYNONYMS.set(word, [...(SYNONYMS.get(word) ?? []), ...others]);
  }
}

// "camas" → "cama"; "limones" → "limon"; "dogs" → "dog".
function stems(word: string): string[] {
  const out: string[] = [];
  if (word.length >= 5 && word.endsWith("es")) out.push(word.slice(0, -2));
  if (word.length >= 4 && word.endsWith("s")) out.push(word.slice(0, -1));
  return out;
}

// Otras formas de buscar una palabra: su singular y sus sinónimos.
function alternatesOf(word: string): string[] {
  const forms = [word, ...stems(word)];
  const alts = new Set<string>(forms.slice(1));
  for (const form of forms) for (const s of SYNONYMS.get(form) ?? []) alts.add(s);
  alts.delete(word);
  return [...alts];
}

type Haystack = { text: string; key: string; tokens: string[]; keyTokens: string[] };

function haystackOf(fields: (string | null | undefined)[]): Haystack {
  const text = normalizeSearch(fields.filter(Boolean).join(" "));
  const tokens = text.split(/[^a-z0-9ñ]+/).filter(Boolean);
  const keyTokens = tokens.map(phoneticWord);
  return { text, key: keyTokens.join(" "), tokens, keyTokens };
}

// Una alternativa (singular, sinónimo) cuenta si alguna palabra del texto
// empieza con ella. Las muy cortas ("te", "pan", "res") tienen que ser la
// palabra completa: "tea" no debe encontrar "tequila".
function altMatches(alt: string, hay: Haystack): boolean {
  if (alt.includes(" ")) return hay.text.includes(alt);
  if (alt.length <= 3) return hay.tokens.includes(alt);
  const key = phoneticWord(alt);
  return hay.tokens.some((t) => t.startsWith(alt)) || hay.keyTokens.some((t) => t.startsWith(key));
}

function wordMatches(word: string, hay: Haystack): boolean {
  if (hay.text.includes(word)) return true;
  if (word.length >= 2 && hay.key.includes(phoneticWord(word))) return true;
  return alternatesOf(word).some((alt) => altMatches(alt, hay));
}

// Distancia de edición con transposiciones ("croqeuta" = 1).
function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const rows: number[][] = [];
  for (let i = 0; i <= a.length; i++) {
    rows.push([i]);
    for (let j = 1; j <= b.length; j++) {
      if (i === 0) {
        rows[0].push(j);
        continue;
      }
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let d = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, rows[i - 2][j - 2] + 1);
      rows[i].push(d);
    }
  }
  return rows[a.length][b.length];
}

function tolerance(length: number) {
  if (length < 4) return 0;
  return length >= 7 ? 2 : 1;
}

// La palabra casi coincide con alguna del texto (o con el principio de una
// más larga, por si aún la está escribiendo).
function closeTo(word: string, hay: Haystack): boolean {
  const key = phoneticWord(word);
  const max = tolerance(key.length);
  if (max === 0) return false;
  return hay.keyTokens.some(
    (t) =>
      editDistance(key, t, max) <= max ||
      (t.length > key.length && editDistance(key, t.slice(0, key.length), max) <= max)
  );
}

// "lemmon" → "lemon" → limón: también se perdona el error en un sinónimo.
// Se calcula una vez por palabra, no por producto.
const nearTermsCache = new Map<string, string[]>();
function nearSynonymTerms(word: string): string[] {
  let terms = nearTermsCache.get(word);
  if (!terms) {
    const max = tolerance(word.length);
    terms = max === 0 ? [] : [...SYNONYMS.keys()].filter((t) => t.length >= 4 && editDistance(word, t, max) <= max);
    if (nearTermsCache.size > 500) nearTermsCache.clear();
    nearTermsCache.set(word, terms);
  }
  return terms;
}

// Una palabra que el diccionario ya conoce ("lemon", "dog") está bien
// escrita: si no hay nada, no hay nada ("lemon" no debe traer "León").
function isKnownWord(word: string) {
  return [word, ...stems(word)].some((w) => SYNONYMS.has(w));
}

function fuzzyWordMatches(word: string, hay: Haystack): boolean {
  if (wordMatches(word, hay)) return true;
  if (isKnownWord(word)) return false;
  if (closeTo(word, hay)) return true;
  return nearSynonymTerms(word).some((term) => wordMatches(term, hay));
}

function queryWords(query: string) {
  return normalizeSearch(query).split(/\s+/).filter(Boolean);
}

export function matchesSearch(query: string, ...fields: (string | null | undefined)[]) {
  const words = queryWords(query);
  if (words.length === 0) return true;
  const hay = haystackOf(fields);
  return words.every((word) => wordMatches(word, hay));
}

// Como matchesSearch pero perdonando errores de dedo. Por sí sola da
// resultados de más ("gato" ≈ "pato"); usar searchPredicate/searchFilter,
// que solo la usan cuando lo escrito no encontró nada.
export function matchesSearchFuzzy(query: string, ...fields: (string | null | undefined)[]) {
  const words = queryWords(query);
  if (words.length === 0) return true;
  const hay = haystackOf(fields);
  return words.every((word) => fuzzyWordMatches(word, hay));
}

// Filtro para una lista: primero lo que coincide; si nada coincide, lo
// que casi coincide.
export function searchPredicate<T>(
  query: string,
  items: T[],
  fieldsOf: (item: T) => (string | null | undefined)[]
): (item: T) => boolean {
  const strict = (item: T) => matchesSearch(query, ...fieldsOf(item));
  if (queryWords(query).length === 0 || items.some(strict)) return strict;
  return (item: T) => matchesSearchFuzzy(query, ...fieldsOf(item));
}

export function searchFilter<T>(query: string, items: T[], fieldsOf: (item: T) => (string | null | undefined)[]): T[] {
  return items.filter(searchPredicate(query, items, fieldsOf));
}

// Relevancia de un resultado (H7, auditoría dic 2026): con "espresso" el
// producto Espresso salía noveno por orden alfabético. Menor = mejor:
// 0 nombre exacto, 1 el nombre empieza con el texto, 2 alguna palabra del
// nombre empieza con él, 3 el nombre lo contiene, 4 coincidió por otro
// campo (categoría), por sinónimo o con error. Lo que suena igual ("kama")
// cuenta como escrito bien.
function rankOn(q: string, n: string): number {
  if (!q) return 4;
  if (n === q) return 0;
  if (n.startsWith(q)) return 1;
  const words = n.split(" ");
  if (words.some((_, i) => words.slice(i).join(" ").startsWith(q))) return 2;
  if (n.includes(q)) return 3;
  return 4;
}

export function searchRank(query: string, name: string): number {
  const q = normalizeSearch(query).replace(/\s+/g, " ");
  const n = normalizeSearch(name).replace(/\s+/g, " ");
  const plain = rankOn(q, n);
  return plain < 4 ? plain : rankOn(searchKey(q), searchKey(n));
}

// Ordena por relevancia respetando el orden original dentro de cada nivel.
export function sortByRelevance<T>(query: string, items: T[], nameOf: (item: T) => string): T[] {
  return items
    .map((item, index) => ({ item, index, rank: searchRank(query, nameOf(item)) }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((x) => x.item);
}
