import type { LoyaltyProgram } from "@prisma/client";
import type { CatalogProduct } from "./catalog";

// Reglas de velocidad de la caja (rediseño UX del POS, fase 1). Puras para
// poder probarlas sin navegador (tests/unit/pos-quick.test.ts).

// Productos de tienda (Pet Shop) con una sola presentación y sin
// modificadores: un toque los agrega a la cuenta, sin abrir el diálogo (que
// solo tendría "Notas"). La comida de la cafetería también es "reventa
// directa", pero ahí la nota sirve para elegir ("de pavo"), así que sigue
// abriendo el diálogo.
export function isQuickAddProduct(product: Pick<CatalogProduct, "businessUnit" | "variants">): boolean {
  if (product.businessUnit !== "PET_SHOP") return false;
  if (product.variants.length !== 1) return false;
  return product.variants[0].modifierGroups.length === 0;
}

// Ejemplo del campo Notas según lo que se vende: "sin azúcar, bien
// caliente" no tiene sentido en un juguete.
export function notesPlaceholder(product: Pick<CatalogProduct, "businessUnit" | "variants">): string {
  if (product.businessUnit === "PET_SHOP") return "Ej. para regalo, quitar etiqueta de precio";
  return isDrinkProduct(product) ? "Ej. sin azúcar, bien caliente" : "Ej. de pavo, sin calentar";
}

// Bebida: su nota la lee la barra ("Nota para barra").
export function isDrinkProduct(product: Pick<CatalogProduct, "businessUnit" | "variants">): boolean {
  if (product.businessUnit === "PET_SHOP") return false;
  return product.variants.some(
    (v) => v.temperature !== null || v.modifierGroups.some((g) => /leche|endulzante|az[uú]car/i.test(g.name))
  );
}

// Texto del botón mientras falta un grupo obligatorio: "Elige el sabor",
// "Elige la leche". El nombre del grupo lo escribe el dueño, así que el
// artículo se deduce de la primera palabra.
export function chooseGroupLabel(groupName: string): string {
  const name = groupName.trim();
  const first = name.split(/\s+/)[0].toLowerCase();
  const plural = /[aeiouáéíóú]s$|(ciones|dades|eles|ores)$/.test(first);
  const singular = plural ? first.replace(/s$/, "") : first;
  const feminine =
    (/(a|ci[oó]n|cione|dad|dade)$/.test(singular) && !/(ma|d[ií]a)$/.test(singular)) || /^(leche|base|crema)$/.test(singular);
  const article = plural ? (feminine ? "las" : "los") : feminine ? "la" : "el";
  return `Elige ${article} ${name.charAt(0).toLowerCase()}${name.slice(1)}`;
}

// "/" y F2 no deben robarle la tecla a quien escribe en un campo.
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!target || typeof (target as HTMLElement).tagName !== "string") return false;
  const el = target as HTMLElement;
  const tag = el.tagName.toLowerCase();
  if (tag === "textarea" || tag === "select") return true;
  if (tag === "input") {
    const type = ((el as HTMLInputElement).type || "text").toLowerCase();
    return !["button", "checkbox", "radio", "submit", "reset"].includes(type);
  }
  return el.isContentEditable === true;
}

// Etiqueta de existencias de una pieza de Pet Shop: "Pieza única" o
// "Quedan N" (hasta 5); null si no aplica o hay de sobra.
export const LOW_PIECES = 5;
export function piecesLabel(stock: number | null | undefined): string | null {
  if (stock == null || stock <= 0 || stock > LOW_PIECES) return null;
  return stock === 1 ? "Pieza única" : `Quedan ${stock}`;
}

// Chip del cliente: puntos/nivel por programa de lealtad y cupones vigentes
// (actions/customers.ts getCustomerLoyaltyChip).
export type CustomerLoyaltyChip = {
  programs: { program: LoyaltyProgram; label: string; points: number; tier: string | null }[];
  coupons: number;
};

// Texto corto para el chip: con un programa "120 pts · Oro"; con varios
// (Cafetería y Pet Shop por separado) "Café 120 · Pet 30" — el nivel de
// cada uno se ve al expandir.
export function loyaltyChipText(chip: CustomerLoyaltyChip | null): string | null {
  // Sin puntos ni nivel no se muestra nada ("★ 0 pts" solo estorba).
  const programs = chip?.programs.filter((p) => p.points > 0 || p.tier) ?? [];
  if (programs.length === 0) return null;
  if (programs.length === 1) {
    const [p] = programs;
    return `${p.points} pts${p.tier ? ` · ${p.tier}` : ""}`;
  }
  const short: Record<LoyaltyProgram, string> = { CAFE: "Café", PET_SHOP: "Pet", GLOBAL: "Total" };
  return programs.map((p) => `${short[p.program]} ${p.points}`).join(" · ");
}

// Lo que escribe el lector en el buscador de clientes: el código de la
// tarjeta (QR de "Mi tarjeta") o, si escanean un enlace, la URL
// .../lealtad/<código>.
export function cardCodeFromScan(text: string): string {
  const trimmed = text.trim();
  const match = trimmed.match(/\/lealtad\/([A-Za-z0-9_-]+)/);
  return match ? match[1] : trimmed;
}
