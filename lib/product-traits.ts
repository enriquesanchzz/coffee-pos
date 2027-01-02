import type { BusinessUnit, ProductTrait, ProductType } from "@prisma/client";

// Qué datos pide el alta de un producto según su categoría (Productos →
// Editar categoría). Una subcategoría hereda los de su categoría padre
// mientras tenga "Igual que <padre>" (inheritTraits).
//
// Módulo puro: lo usan el formulario de alta, la edición de categorías,
// las acciones y las pruebas.

export const PRODUCT_TRAITS: {
  value: ProductTrait;
  label: string;
  hint: string;
  units: BusinessUnit[];
}[] = [
  {
    value: "PREPARADO",
    label: "Se prepara con receta",
    hint: "Bebidas y comida: temperatura, onzas, receta, leches y extras. Sin existencias por pieza.",
    units: ["CAFE", "PET_SHOP"],
  },
  { value: "TALLA", label: "Talla", hint: "Talla de cada variante (XS, S, M…).", units: ["PET_SHOP", "CAFE"] },
  {
    value: "MEDIDAS",
    label: "Medidas de ropa",
    hint: "Cuello, pecho, lomo, peso y razas de ejemplo.",
    units: ["PET_SHOP", "CAFE"],
  },
  {
    value: "TAMANO",
    label: "Tamaño",
    hint: "Tamaño de cada variante (chico, mediano, grande…): camas, transportadoras, platos.",
    units: ["PET_SHOP", "CAFE"],
  },
  { value: "COLOR", label: "Color", hint: "Color de cada variante.", units: ["PET_SHOP", "CAFE"] },
  {
    value: "COMESTIBLE",
    label: "Comestible",
    hint: "Ingredientes (avisos de alergias de mascotas en caja) y caducidad en cada entrada.",
    units: ["PET_SHOP"],
  },
  { value: "MORDIDA", label: "Nivel de mordida", hint: "Suave, moderada o fuerte (juguetes).", units: ["PET_SHOP"] },
  { value: "TAMANO_PERRO", label: "Tamaño de perro", hint: "Para qué tamaño es (filtro de la tienda).", units: ["PET_SHOP"] },
  { value: "CONDICION", label: "Estado de la pieza", hint: "Nuevo, como nuevo, buen estado… (segunda mano).", units: ["PET_SHOP"] },
];

const ORDER = PRODUCT_TRAITS.map((t) => t.value);

export function traitsForUnit(unit: BusinessUnit) {
  return PRODUCT_TRAITS.filter((t) => t.units.includes(unit));
}

// Limpia lo que llega de un formulario: solo valores conocidos del negocio,
// sin repetir y en orden.
export function normalizeTraits(raw: readonly string[] | null | undefined, unit: BusinessUnit): ProductTrait[] {
  const allowed = new Set(traitsForUnit(unit).map((t) => t.value as string));
  const picked = new Set((raw ?? []).filter((t) => allowed.has(t)));
  return ORDER.filter((t) => picked.has(t));
}

export type TraitCategory = {
  id: string;
  parentId: string | null;
  traits: readonly ProductTrait[];
  inheritTraits: boolean;
};

// Lo que pide de verdad una categoría: la suya, o la de su padre si hereda.
export function effectiveTraits(categoryId: string, categories: readonly TraitCategory[]): ProductTrait[] {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const category = byId.get(categoryId);
  if (!category) return [];
  const parent = category.parentId ? byId.get(category.parentId) : undefined;
  const source = parent && category.inheritTraits ? parent : category;
  return ORDER.filter((t) => source.traits.includes(t));
}

// Si un producto puede pasar a una categoría de ese negocio: dentro del suyo
// siempre; a otro, solo lo de reventa de Cafetería a Pet Shop (al revés
// perdería el control de sus existencias).
export function canMoveToUnit(type: ProductType, from: BusinessUnit, to: BusinessUnit) {
  return from === to || (type === "REVENTA_DIRECTA" && from === "CAFE" && to === "PET_SHOP");
}

export function hasTrait(traits: readonly ProductTrait[], trait: ProductTrait) {
  return traits.includes(trait);
}

// Resumen corto para la tarjeta de una categoría ("Talla · Medidas de ropa · Color").
export function traitsSummary(traits: readonly ProductTrait[]): string {
  if (traits.length === 0) return "Solo nombre, precio y existencias";
  return traits.map((t) => PRODUCT_TRAITS.find((p) => p.value === t)?.label ?? t).join(" · ");
}
