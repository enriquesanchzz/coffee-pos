// Venta complementaria ("Combínalo con"): partes puras (pruebas en
// tests/unit/complementos.test.ts).

export const COMPLEMENT_DAYS = 180;
export const COMPLEMENT_LIMIT = 4;
// Pares vistos al menos estas veces para contar como "se compran juntos".
export const COMPLEMENT_MIN_TOGETHER = 2;

// Cuántas veces aparece cada par de productos en la misma compra (cada
// compra cuenta una vez por par, aunque lleve varias piezas).
export function coPurchaseCounts(baskets: string[][]): Map<string, Map<string, number>> {
  const pairs = new Map<string, Map<string, number>>();
  for (const basket of baskets) {
    const ids = Array.from(new Set(basket));
    if (ids.length < 2 || ids.length > 30) continue;
    for (const a of ids) {
      for (const b of ids) {
        if (a === b) continue;
        let row = pairs.get(a);
        if (!row) pairs.set(a, (row = new Map()));
        row.set(b, (row.get(b) ?? 0) + 1);
      }
    }
  }
  return pairs;
}

export type ComplementCandidate = { id: string; categoryKey: string; sold: number; available: boolean };

// Sugerencias para lo que el cliente ve o lleva (`forIds`): primero lo que
// más se compra junto con eso; si no alcanza, lo más vendido de las mismas
// categorías; nunca lo que ya lleva ni lo agotado.
export function pickComplements(input: {
  forIds: string[];
  pairs: Map<string, Map<string, number>>;
  candidates: ComplementCandidate[];
  limit?: number;
  minTogether?: number;
}): string[] {
  const limit = input.limit ?? COMPLEMENT_LIMIT;
  const minTogether = input.minTogether ?? COMPLEMENT_MIN_TOGETHER;
  const exclude = new Set(input.forIds);
  const byId = new Map(input.candidates.map((c) => [c.id, c]));
  const usable = (id: string) => !exclude.has(id) && !!byId.get(id)?.available;

  const scores = new Map<string, number>();
  for (const id of input.forIds) {
    for (const [other, count] of input.pairs.get(id) ?? []) {
      if (count >= minTogether && usable(other)) scores.set(other, (scores.get(other) ?? 0) + count);
    }
  }
  const picked = [...scores]
    .sort((a, b) => b[1] - a[1] || (byId.get(b[0])!.sold - byId.get(a[0])!.sold) || a[0].localeCompare(b[0]))
    .map(([id]) => id)
    .slice(0, limit);

  if (picked.length < limit) {
    const categories = new Set(input.forIds.map((id) => byId.get(id)?.categoryKey).filter(Boolean));
    const fill = input.candidates
      .filter((c) => categories.has(c.categoryKey) && usable(c.id) && !picked.includes(c.id) && c.sold > 0)
      .sort((a, b) => b.sold - a.sold || a.id.localeCompare(b.id));
    for (const c of fill) {
      if (picked.length >= limit) break;
      picked.push(c.id);
    }
  }
  return picked;
}
