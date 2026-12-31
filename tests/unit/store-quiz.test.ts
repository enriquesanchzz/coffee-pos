import { test } from "node:test";
import assert from "node:assert/strict";
import type { StoreProduct } from "../../lib/online-store";
import { answersSummary, EMPTY_ANSWERS, productPet, quizOptions, recommendProducts } from "../../lib/store-quiz";

function item(id: string, extra: Partial<StoreProduct> & { price?: number; stock?: number } = {}): StoreProduct {
  const { price = 100, stock = 3, ...rest } = extra;
  return {
    id,
    name: id,
    imageUrl: null,
    images: [],
    description: null,
    category: "Juguetes",
    categoryShort: "Juguetes",
    subcategory: null,
    tint: 0,
    dogSizes: [],
    collections: [],
    secondHand: false,
    featured: false,
    sold: 0,
    createdAt: 0,
    condition: null,
    conditionNote: null,
    breedExamples: [],
    chewLevel: null,
    tagline: null,
    brand: null,
    allergens: [],
    keyPoints: [],
    variants: [{ id: `${id}-v`, name: "Única", price, available: stock, size: null, neckCm: null, chestCm: null, backCm: null, weightMinKg: null, weightMaxKg: null }],
    ...rest,
  };
}

const ids = (r: { products: StoreProduct[] }) => r.products.map((p) => p.id);

test("para quién es: por el nombre o la categoría; lo que no dice, para cualquiera", () => {
  assert.equal(productPet(item("Rascador", { category: "Gatos" })), "GATO");
  assert.equal(productPet(item("Suéter para perro")), "PERRO");
  assert.equal(productPet(item("Pelota", { dogSizes: ["CHICO"] })), "PERRO");
  assert.equal(productPet(item("Plato")), null);
});

test("deja fuera agotados, lo de otra mascota, otro tamaño, ingredientes y presupuesto", () => {
  const products = [
    item("agotado", { stock: 0 }),
    item("gato", { category: "Gatos" }),
    item("grande", { dogSizes: ["GRANDE"] }),
    item("chico", { dogSizes: ["CHICO", "MINI"] }),
    item("pollo", { allergens: ["Pollo"] }),
    item("caro", { price: 900 }),
    item("plato"),
  ];
  const r = recommendProducts(products, { ...EMPTY_ANSWERS, pet: "PERRO", size: "CHICO", avoid: ["pollo"], budget: 500 });
  assert.deepEqual(ids(r).sort(), ["chico", "plato"]);
  assert.equal(ids(r)[0], "chico", "el de su tamaño primero");
});

test("mordida: un mordelón fuerte solo ve juguetes fuertes o sin dato", () => {
  const products = [item("suave", { chewLevel: "SOFT" }), item("fuerte", { chewLevel: "STRONG" }), item("normal", { chewLevel: "MODERATE" }), item("cama")];
  assert.deepEqual(ids(recommendProducts(products, { ...EMPTY_ANSWERS, chew: "STRONG" })), ["fuerte", "cama"]);
  assert.equal(recommendProducts(products, { ...EMPTY_ANSWERS, chew: "SOFT" }).products.length, 4);
});

test("sin nada de la categoría elegida, sugiere de otras y lo avisa", () => {
  const products = [item("pelota"), item("collar", { category: "Accesorios", stock: 0 })];
  const r = recommendProducts(products, { ...EMPTY_ANSWERS, category: "Accesorios" });
  assert.deepEqual(ids(r), ["pelota"]);
  assert.equal(r.relaxedCategory, true);
  assert.equal(recommendProducts(products, { ...EMPTY_ANSWERS, category: "Juguetes" }).relaxedCategory, false);
});

test("ordena destacados y más vendidos, y corta en 6", () => {
  const products = Array.from({ length: 9 }, (_, i) => item(`p${i}`, { sold: i }));
  products[2].featured = true;
  const r = recommendProducts(products, EMPTY_ANSWERS);
  assert.equal(r.products.length, 6);
  assert.deepEqual(ids(r).slice(0, 3), ["p2", "p8", "p7"]);
});

test("las preguntas salen de lo que hay en la tienda", () => {
  const o = quizOptions([
    item("a", { allergens: ["Pollo", "pollo"] }),
    item("b", { category: "Ropa", chewLevel: "SOFT", allergens: ["Res"] }),
    item("c", { category: "Gatos", stock: 0 }),
  ]);
  assert.equal(o.hasCats, false, "lo de gato agotado no cuenta");
  assert.equal(o.hasChew, true);
  assert.deepEqual(o.categories, ["Juguetes", "Ropa"]);
  assert.deepEqual(o.allergens, [{ key: "pollo", label: "pollo" }, { key: "res", label: "Res" }]);
});

test("resumen de lo que se contestó", () => {
  assert.equal(
    answersSummary({ pet: "PERRO", size: "MEDIANO", chew: "STRONG", category: "Juguetes", avoid: ["pollo"], budget: 500 }),
    "Para perro mediano, mordida fuerte, juguetes, sin pollo, hasta $500"
  );
  assert.equal(answersSummary({ ...EMPTY_ANSWERS, size: "MINI" }), "Para perro mini", "sin pregunta de mascota");
  assert.equal(answersSummary({ ...EMPTY_ANSWERS, budget: 200 }), "Hasta $200");
  assert.equal(answersSummary(EMPTY_ANSWERS), "Lo más recomendado de la tienda");
});
