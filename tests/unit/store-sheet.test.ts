import { test } from "node:test";
import assert from "node:assert/strict";
import {
  chewLevelLabel,
  cleanList,
  conditionLabel,
  hasCents,
  isUniquePiece,
  measuresLabel,
  parseMeasure,
  parseSizeGuide,
  validateWeights,
  weightLabel,
} from "../../lib/store-sheet";

const none = { neckCm: null, chestCm: null, backCm: null, weightMinKg: null, weightMaxKg: null };

test("medidas y peso: solo lo capturado, sin ceros de más", () => {
  assert.equal(measuresLabel(none), null);
  assert.equal(measuresLabel({ ...none, neckCm: 28, chestCm: 40.5 }), "Cuello 28 cm · Pecho 40.5 cm");
  assert.equal(measuresLabel({ ...none, backCm: 30 }), "Lomo 30 cm");
  assert.equal(weightLabel(none), null);
  assert.equal(weightLabel({ ...none, weightMinKg: 3, weightMaxKg: 5 }), "3 a 5 kg");
  assert.equal(weightLabel({ ...none, weightMinKg: 4, weightMaxKg: 4 }), "4 kg");
  assert.equal(weightLabel({ ...none, weightMaxKg: 5 }), "Hasta 5 kg");
  assert.equal(weightLabel({ ...none, weightMinKg: 2.5 }), "Desde 2.5 kg");
});

test("medida capturada: vacío = null, coma decimal, fuera de rango = error", () => {
  assert.equal(parseMeasure("", "Cuello", 200), null);
  assert.equal(parseMeasure("  ", "Cuello", 200), null);
  assert.equal(parseMeasure("28,5", "Cuello", 200), 28.5);
  assert.equal(parseMeasure("30.04", "Lomo", 200), 30);
  assert.throws(() => parseMeasure("0", "Cuello", 200), /Cuello/);
  assert.throws(() => parseMeasure("abc", "Pecho", 250), /Pecho/);
  assert.throws(() => parseMeasure("500", "Pecho", 250), /Pecho/);
  assert.throws(() => validateWeights(6, 3), /mínimo/);
  validateWeights(3, null);
});

test("listas: sin vacíos, viñetas, repetidos, con tope", () => {
  assert.deepEqual(cleanList([" Chihuahua", "", "pug", "Pug", "• Yorkie "], 6, 40), ["Chihuahua", "pug", "Yorkie"]);
  assert.deepEqual(cleanList(["a", "b", "c", "d", "e"], 4, 120), ["a", "b", "c", "d"]);
  assert.deepEqual(cleanList(["x".repeat(200)], 4, 120), ["x".repeat(120)]);
});

test("etiquetas de estado y mordida", () => {
  assert.equal(conditionLabel("LIKE_NEW"), "Como nueva");
  assert.equal(conditionLabel(null), null);
  assert.equal(chewLevelLabel("STRONG"), "Fuerte");
  assert.equal(chewLevelLabel("OTRO"), null);
});

test("guía de tallas: filas limpias, sin talla se ignora, basura fuera", () => {
  assert.deepEqual(parseSizeGuide(null), []);
  assert.deepEqual(parseSizeGuide({ size: "M" }), []);
  assert.deepEqual(
    parseSizeGuide([
      { size: " S ", neck: "22–26", chest: 34, back: "", weight: "2 a 4" },
      { size: "", neck: "30" },
      "basura",
      { size: "M", extra: "x" },
    ]),
    [
      { size: "S", neck: "22–26", chest: "34", back: "", weight: "2 a 4" },
      { size: "M", neck: "", chest: "", back: "", weight: "" },
    ]
  );
  assert.equal(parseSizeGuide(Array.from({ length: 30 }, (_, i) => ({ size: String(i) }))).length, 20);
});

test("pieza única y precios con centavos", () => {
  assert.equal(isUniquePiece({ secondHand: true, variants: [{ available: 1 }] }), true);
  assert.equal(isUniquePiece({ secondHand: true, variants: [{ available: 2 }] }), false);
  assert.equal(isUniquePiece({ secondHand: false, variants: [{ available: 1 }] }), false);
  assert.equal(isUniquePiece({ secondHand: true, variants: [{ available: 1 }, { available: 0 }] }), false);
  assert.equal(hasCents(228.81), true);
  assert.equal(hasCents(229), false);
  assert.equal(hasCents(0.1 + 0.2 + 99.7), false);
});
