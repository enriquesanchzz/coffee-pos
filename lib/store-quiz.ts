import type { StoreProduct } from "./online-store";
import { allergenKey } from "./allergens";
import { normalizeText } from "./store-taxonomy";
import { DOG_SIZES, type DogSizeValue } from "./store-look";
import type { ChewLevelValue } from "./store-sheet";

// Quiz "¿Qué le compro?" de la tienda en línea (/tienda/quiz): unas
// preguntas sobre la mascota y lo que se busca, y una lista corta de
// productos. Usa solo lo que ya tiene cada producto (tamaño de perro,
// nivel de mordida, ingredientes, categoría y precio): no hay que capturar
// nada nuevo. Módulo puro: lo usan la página y las pruebas.

export type QuizPet = "PERRO" | "GATO";
export type QuizAnswers = {
  pet: QuizPet | null;
  // Solo perros. null = "No sé / varios".
  size: DogSizeValue | null;
  // Juguetes. null = "No sé".
  chew: ChewLevelValue | null;
  // Categoría principal elegida. null = "Lo que sea".
  category: string | null;
  // Ingredientes que no puede comer (allergenKey).
  avoid: string[];
  // Precio máximo por pieza. null = sin límite.
  budget: number | null;
};

export const EMPTY_ANSWERS: QuizAnswers = { pet: null, size: null, chew: null, category: null, avoid: [], budget: null };
export const QUIZ_BUDGETS = [200, 500, 1000] as const;
export const QUIZ_RESULTS = 6;

// ?mascota=perro|gato (botones de la portada).
export function parseQuizPet(raw: string | string[] | undefined): QuizPet | null {
  return raw === "perro" ? "PERRO" : raw === "gato" ? "GATO" : null;
}

const CAT_RE = /\b(gat[oa]s?|gatit[oa]s?|felin[oa]s?|michis?)\b/;
const DOG_RE = /\b(perr[oa]s?|perrit[oa]s?|cachorr[oa]s?|canin[oa]s?)\b/;

// ¿Para quién es? Por el nombre del producto y de sus categorías. Lo que no
// dice ninguna de las dos sirve para cualquiera (camas, platos...).
export function productPet(p: Pick<StoreProduct, "name" | "category" | "subcategory" | "dogSizes">): QuizPet | null {
  const text = normalizeText([p.category, p.subcategory ?? "", p.name].join(" "));
  const cat = CAT_RE.test(text);
  const dog = DOG_RE.test(text) || p.dogSizes.length > 0;
  if (cat && !dog) return "GATO";
  if (dog && !cat) return "PERRO";
  return null;
}

export function lowestAvailablePrice(p: StoreProduct): number | null {
  const prices = p.variants.filter((v) => v.available > 0).map((v) => v.price);
  return prices.length ? Math.min(...prices) : null;
}

// Mordida: un mordelón fuerte necesita juguetes fuertes; uno moderado,
// moderados o fuertes; uno suave puede con todos.
const CHEW_RANK: Record<ChewLevelValue, number> = { SOFT: 0, MODERATE: 1, STRONG: 2 };

function chewFits(product: ChewLevelValue | null, pet: ChewLevelValue | null): boolean {
  if (!pet || !product) return true;
  return CHEW_RANK[product] >= CHEW_RANK[pet];
}

// Lo que hay en la tienda para armar las preguntas: si hay algo para gato,
// las categorías con existencias y los ingredientes que aparecen en algún
// producto.
export function quizOptions(products: readonly StoreProduct[]) {
  const inStock = products.filter((p) => lowestAvailablePrice(p) !== null);
  const categories = [...new Set(inStock.map((p) => p.category))].sort((a, b) => a.localeCompare(b, "es"));
  const allergens = new Map<string, string>();
  for (const p of inStock) for (const tag of p.allergens) allergens.set(allergenKey(tag), tag);
  return {
    hasCats: inStock.some((p) => productPet(p) === "GATO"),
    hasChew: inStock.some((p) => p.chewLevel !== null),
    categories,
    allergens: [...allergens.entries()].map(([key, label]) => ({ key, label })).sort((a, b) => a.label.localeCompare(b.label, "es")),
  };
}

// Lo que no puede ser: agotado, para otra mascota, de otra categoría, con
// algo que no puede comer, más caro que el presupuesto o de otro tamaño.
function fits(p: StoreProduct, a: QuizAnswers, strictCategory: boolean): boolean {
  const price = lowestAvailablePrice(p);
  if (price === null) return false;
  if (a.budget !== null && price > a.budget) return false;
  const pet = productPet(p);
  if (a.pet && pet && pet !== a.pet) return false;
  if (strictCategory && a.category && p.category !== a.category) return false;
  if (a.avoid.length && p.allergens.some((t) => a.avoid.includes(allergenKey(t)))) return false;
  if (a.pet !== "GATO" && a.size && p.dogSizes.length && !p.dogSizes.includes(a.size)) return false;
  if (!chewFits(p.chewLevel, a.chew)) return false;
  return true;
}

// Entre los que sí pueden ser: primero los que dicen justo lo que se pidió
// (su tamaño, su mordida, para su mascota), luego destacados, mejor
// calificados y más vendidos.
function score(p: StoreProduct, a: QuizAnswers): number {
  let s = 0;
  if (a.pet && productPet(p) === a.pet) s += 3;
  if (a.size && p.dogSizes.includes(a.size)) s += 3;
  if (a.chew && p.chewLevel === a.chew) s += 3;
  if (a.category && p.category === a.category) s += 4;
  if (p.featured) s += 2;
  if (p.rating && p.rating.average >= 4) s += 1;
  if (p.flash) s += 1;
  return s;
}

export type QuizResult = {
  products: StoreProduct[];
  // Sin nada de la categoría elegida: se sugiere de otras.
  relaxedCategory: boolean;
};

export function recommendProducts(products: readonly StoreProduct[], answers: QuizAnswers, limit = QUIZ_RESULTS): QuizResult {
  const rank = (list: StoreProduct[]) =>
    list
      .map((p) => ({ p, s: score(p, answers) }))
      .sort((x, y) => y.s - x.s || y.p.sold - x.p.sold || y.p.createdAt - x.p.createdAt)
      .slice(0, limit)
      .map((x) => x.p);
  const strict = products.filter((p) => fits(p, answers, true));
  if (strict.length > 0 || !answers.category) return { products: rank(strict), relaxedCategory: false };
  return { products: rank(products.filter((p) => fits(p, answers, false))), relaxedCategory: true };
}

// "Para perro mediano, mordida fuerte, sin pollo, hasta $500".
export function answersSummary(a: QuizAnswers, allergenLabel: (key: string) => string = (k) => k): string {
  const parts: string[] = [];
  if (a.pet === "GATO") parts.push("Para gato");
  else {
    // Sin productos para gato no se pregunta la mascota: el tamaño ya dice
    // que es perro.
    const size = DOG_SIZES.find((d) => d.value === a.size)?.label.toLowerCase();
    if (size) parts.push(`Para perro ${size}`);
    else if (a.pet === "PERRO") parts.push("Para perro");
  }
  if (a.chew) parts.push(`mordida ${{ SOFT: "suave", MODERATE: "moderada", STRONG: "fuerte" }[a.chew]}`);
  if (a.category) parts.push(a.category.toLowerCase());
  if (a.avoid.length) parts.push(`sin ${a.avoid.map(allergenLabel).join(", ")}`);
  if (a.budget !== null) parts.push(`hasta $${a.budget}`);
  if (!parts.length) return "Lo más recomendado de la tienda";
  const text = parts.join(", ");
  return text[0].toUpperCase() + text.slice(1);
}
