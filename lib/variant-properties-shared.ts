// Propiedades de las variantes (Product.variantProperties): en qué cambian
// las variantes de un producto, ej. Color y Tamaño. Hasta 2. Cada variante
// guarda sus valores en el mismo orden (ProductVariant.propertyValues) y su
// nombre sale de ellos ("Rojo · Chico"). Sin dependencias del servidor.

export const PROPERTY_SUGGESTIONS = ["Color", "Tamaño", "Talla", "Aroma", "Sabor", "Largo", "Peso", "Material"] as const;
export const PROPERTIES_MAX = 2;
export const PROPERTY_NAME_MAX = 20;
export const PROPERTY_VALUE_MAX = 40;

const clean = (text: string) => text.replace(/\s+/g, " ").trim();
const key = (text: string) =>
  clean(text)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

// "  aroma " → "Aroma"; sin repetidas; hasta 2.
export function normalizeProperties(names: readonly string[]): string[] {
  const out: string[] = [];
  for (const raw of names) {
    const name = clean(raw);
    if (!name) continue;
    if (name.length > PROPERTY_NAME_MAX) throw new Error(`El nombre de la propiedad puede tener hasta ${PROPERTY_NAME_MAX} caracteres.`);
    const pretty = name.charAt(0).toUpperCase() + name.slice(1);
    if (out.some((p) => key(p) === key(pretty))) continue;
    out.push(pretty);
  }
  if (out.length > PROPERTIES_MAX) throw new Error(`Las variantes pueden cambiar en hasta ${PROPERTIES_MAX} propiedades.`);
  return out;
}

// Los valores de una variante, uno por propiedad y todos capturados.
export function cleanPropertyValues(properties: readonly string[], values: readonly string[], label = "La variante"): string[] {
  return properties.map((property, i) => {
    const value = clean(values[i] ?? "");
    if (!value) throw new Error(`${label}: captura ${property.toLowerCase()}.`);
    if (value.length > PROPERTY_VALUE_MAX) throw new Error(`${label}: ${property.toLowerCase()} puede tener hasta ${PROPERTY_VALUE_MAX} caracteres.`);
    return value;
  });
}

// "Rojo · Chico".
export function variantNameFromValues(values: readonly string[]): string {
  return values.map(clean).filter(Boolean).join(" · ");
}

// La tienda filtra por talla y muestra el color: si las propiedades incluyen
// Talla o Color, esos valores también van a ProductVariant.size / .color.
export function legacyFields(properties: readonly string[], values: readonly string[]): { size?: string; color?: string } {
  const out: { size?: string; color?: string } = {};
  properties.forEach((p, i) => {
    const value = clean(values[i] ?? "");
    if (!value) return;
    if (key(p) === "talla") out.size = value;
    if (key(p) === "color") out.color = value;
  });
  return out;
}

// Dos variantes con los mismos valores serían la misma: se avisa cuál.
export function duplicateCombination(rows: readonly (readonly string[])[]): string | null {
  const seen = new Set<string>();
  for (const values of rows) {
    const k = values.map(key).join("|");
    if (seen.has(k)) return variantNameFromValues(values);
    seen.add(k);
  }
  return null;
}

// Al cambiar las propiedades de un producto, lo capturado sigue a su
// propiedad (por nombre): ["Talla","Color"] → ["Color","Aroma"] lleva el
// color a la primera posición y deja Aroma vacío.
export function remapPropertyValues(current: readonly string[], next: readonly string[], values: readonly string[]): string[] {
  return next.map((p) => {
    const i = current.findIndex((c) => key(c) === key(p));
    return i >= 0 ? (values[i] ?? "") : "";
  });
}

// Valores iniciales de una variante para una propiedad que antes no tenía
// el producto: Talla y Color se toman de los campos de siempre.
export function seedPropertyValue(property: string, variant: { size?: string | null; color?: string | null }): string {
  if (key(property) === "talla") return variant.size ?? "";
  if (key(property) === "color") return variant.color ?? "";
  return "";
}
