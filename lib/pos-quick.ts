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
  const isDrink = product.variants.some(
    (v) => v.temperature !== null || v.modifierGroups.some((g) => /leche|endulzante|az[uú]car/i.test(g.name))
  );
  return isDrink ? "Ej. sin azúcar, bien caliente" : "Ej. de pavo, sin calentar";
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
