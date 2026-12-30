import type { CatalogModifierGroup } from "@/lib/catalog";

// Por groupId: set de modifierOptionId seleccionados.
export type ModifierSelection = Record<string, Set<string>>;

export const MILK_GROUP_NAME = "Tipo de leche";

// Selección inicial de una variante: "Leche entera" (la opción base
// auto-generada, ver "Módulo Productos") viene preseleccionada en "Tipo de
// leche" — el cliente pide sustituir solo cuando de verdad quiere otra
// leche. Se identifica por nombre de grupo (no solo por
// isSubstitution:false, que "Extras" también usa para todas sus opciones y
// esas NO deben preseleccionarse).
export function defaultModifierSelection(groups: CatalogModifierGroup[]): ModifierSelection {
  const selection: ModifierSelection = {};
  for (const group of groups) {
    if (group.name !== MILK_GROUP_NAME) continue;
    const base = group.options.find((o) => !o.isSubstitution);
    if (base) selection[group.id] = new Set([base.id]);
  }
  return selection;
}

// Cada variante (Chico/Mediano/Grande, Caliente/Frío) trae sus propios
// grupos de modificadores con ids propios. Antes, al cambiar de tamaño la
// selección seguía apuntando a los ids de la variante anterior y la bebida
// entraba al carrito sin leche ni extras (auditoría 10/12/2026, H1). Aquí
// se pasa por nombre de grupo + nombre de opción; lo que no exista en la
// nueva variante se suelta, y si "Tipo de leche" queda vacío vuelve a la
// leche base.
export function carryModifierSelection(
  prevGroups: CatalogModifierGroup[],
  prevSelected: ModifierSelection,
  nextGroups: CatalogModifierGroup[]
): ModifierSelection {
  const defaults = defaultModifierSelection(nextGroups);
  const next: ModifierSelection = {};
  for (const group of nextGroups) {
    const prevGroup = prevGroups.find((g) => g.name === group.name);
    const prevIds = prevGroup ? prevSelected[prevGroup.id] : undefined;
    const prevNames = new Set(
      (prevGroup?.options ?? []).filter((o) => prevIds?.has(o.id)).map((o) => o.name)
    );
    let matched = group.options.filter((o) => prevNames.has(o.name)).map((o) => o.id);
    if (!group.allowMultiple) matched = matched.slice(0, 1);
    if (matched.length > 0) next[group.id] = new Set(matched);
    else if (defaults[group.id]) next[group.id] = defaults[group.id];
  }
  return next;
}

// Selección de una línea de la cuenta al abrirla con "Cambiar". Los ids se
// buscan en la variante; si el catálogo cambió desde que se agregó (receta
// editada), se intenta por nombre y lo que ya no exista se suelta.
export function selectionFromLine(
  groups: CatalogModifierGroup[],
  modifiers: { modifierOptionId: string; name: string }[]
): ModifierSelection {
  const selection: ModifierSelection = {};
  const ids = new Set(groups.flatMap((g) => g.options.map((o) => o.id)));
  const pickedIds = new Set(modifiers.map((m) => m.modifierOptionId));
  const lostNames = new Set(modifiers.filter((m) => !ids.has(m.modifierOptionId)).map((m) => m.name));
  for (const group of groups) {
    let picked = group.options.filter((o) => pickedIds.has(o.id));
    if (picked.length === 0) picked = group.options.filter((o) => lostNames.has(o.name));
    if (!group.allowMultiple) picked = picked.slice(0, 1);
    if (picked.length > 0) selection[group.id] = new Set(picked.map((o) => o.id));
  }
  return { ...defaultModifierSelection(groups), ...selection };
}
