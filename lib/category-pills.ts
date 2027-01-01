import type { BusinessUnit } from "@prisma/client";

// Categorías de Productos como filas de pastillas. Las de Pet Shop van
// directo en la primera; las de Cafetería, dentro de "Cafetería". La fila
// siguiente sale al elegir una que tiene otras adentro.

export const CAFE_PILL = "cafeteria";

type Category = { id: string; name: string; parentId: string | null; businessUnit: BusinessUnit };
export type CategoryPill = { id: string; name: string; empty: boolean };
export type CategoryPillRow = { label: string; pills: CategoryPill[]; active: string | null };

export function categoryPills<C extends Category>(
  categories: C[],
  // Productos que se están viendo, por su categoría directa.
  counts: Map<string, number>,
  selected: string
) {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const childrenOf = (id: string) => categories.filter((c) => c.parentId === id);
  const tops = categories.filter((c) => !c.parentId || !byId.has(c.parentId));
  const withChildren = (c: C) => [c, ...childrenOf(c.id)];
  const isEmpty = (list: C[]) => list.every((c) => !counts.get(c.id));
  // Las vacías al final, para poder llenarlas o borrarlas.
  const pillsFor = (list: C[]): CategoryPill[] =>
    list
      .map((c) => ({ id: c.id, name: c.name, empty: isEmpty(withChildren(c)) }))
      .sort((a, b) => Number(a.empty) - Number(b.empty) || a.name.localeCompare(b.name, "es"));

  const petTops = tops.filter((c) => c.businessUnit === "PET_SHOP");
  const cafeTops = tops.filter((c) => c.businessUnit === "CAFE");
  const cafeAll = cafeTops.flatMap(withChildren);

  const current = byId.get(selected) ?? null;
  const top = current ? (byId.get(current.parentId ?? "") ?? current) : null;
  const inCafe = cafeTops.length > 0 && (selected === CAFE_PILL || top?.businessUnit === "CAFE");

  const first = pillsFor(petTops);
  if (cafeTops.length > 0) {
    const cafe = { id: CAFE_PILL, name: "Cafetería", empty: isEmpty(cafeAll) };
    const firstEmpty = first.findIndex((p) => p.empty);
    if (cafe.empty || firstEmpty < 0) first.push(cafe);
    else first.splice(firstEmpty, 0, cafe);
  }
  const rows: CategoryPillRow[] = [{ label: "Categorías", pills: first, active: inCafe ? CAFE_PILL : (top?.id ?? null) }];
  if (inCafe) rows.push({ label: "Categorías de Cafetería", pills: pillsFor(cafeTops), active: top?.id ?? null });
  if (top && childrenOf(top.id).length > 0) {
    rows.push({ label: `Subcategorías de ${top.name}`, pills: pillsFor(childrenOf(top.id)), active: current !== top ? current!.id : null });
  }

  const shown = current ? withChildren(current) : inCafe ? cafeAll : null;
  return {
    rows,
    current,
    // null: todas.
    ids: shown && new Set(shown.map((c) => c.id)),
    // Negocio que se está viendo, para una categoría nueva.
    unit: (inCafe ? "CAFE" : "PET_SHOP") as BusinessUnit,
  };
}
