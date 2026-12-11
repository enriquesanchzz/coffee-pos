// Búsqueda tolerante para el mostrador (QA-013): sin acentos ni
// mayúsculas, y cada palabra de la consulta debe aparecer en alguno de los
// campos ("latte grande" encuentra "Latte" en la categoría "Café"...).
export function normalizeSearch(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
}

export function matchesSearch(query: string, ...fields: (string | null | undefined)[]) {
  const words = normalizeSearch(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = normalizeSearch(fields.filter(Boolean).join(" "));
  return words.every((word) => haystack.includes(word));
}

// Relevancia de un resultado (H7, auditoría dic 2026): con "espresso" el
// producto Espresso salía noveno por orden alfabético. Menor = mejor:
// 0 nombre exacto, 1 el nombre empieza con el texto, 2 alguna palabra del
// nombre empieza con él, 3 el nombre lo contiene, 4 coincidió por otro
// campo (categoría).
export function searchRank(query: string, name: string): number {
  const q = normalizeSearch(query).replace(/\s+/g, " ");
  const n = normalizeSearch(name).replace(/\s+/g, " ");
  if (!q) return 4;
  if (n === q) return 0;
  if (n.startsWith(q)) return 1;
  const words = n.split(" ");
  if (words.some((_, i) => words.slice(i).join(" ").startsWith(q))) return 2;
  if (n.includes(q)) return 3;
  return 4;
}

// Ordena por relevancia respetando el orden original dentro de cada nivel.
export function sortByRelevance<T>(query: string, items: T[], nameOf: (item: T) => string): T[] {
  return items
    .map((item, index) => ({ item, index, rank: searchRank(query, nameOf(item)) }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((x) => x.item);
}
