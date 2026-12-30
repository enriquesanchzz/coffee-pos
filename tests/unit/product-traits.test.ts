import { test } from "node:test";
import assert from "node:assert/strict";
import { effectiveTraits, normalizeTraits, traitsSummary } from "../../lib/product-traits";

const categories = [
  { id: "ropa", parentId: null, traits: ["COLOR", "TALLA"] as const, inheritTraits: true },
  { id: "chamarras", parentId: "ropa", traits: [] as const, inheritTraits: true },
  { id: "disfraces", parentId: "ropa", traits: ["COLOR"] as const, inheritTraits: false },
  { id: "limpieza", parentId: null, traits: [] as const, inheritTraits: true },
];

test("una subcategoría hereda lo que pide su padre, salvo que tenga lo suyo", () => {
  assert.deepEqual(effectiveTraits("ropa", categories), ["TALLA", "COLOR"]);
  assert.deepEqual(effectiveTraits("chamarras", categories), ["TALLA", "COLOR"]);
  assert.deepEqual(effectiveTraits("disfraces", categories), ["COLOR"]);
  assert.deepEqual(effectiveTraits("limpieza", categories), []);
  assert.deepEqual(effectiveTraits("no-existe", categories), []);
});

test("normalizeTraits: solo valores del negocio, sin repetir y en orden", () => {
  assert.deepEqual(normalizeTraits(["COLOR", "TALLA", "COLOR", "INVENTADO"], "PET_SHOP"), ["TALLA", "COLOR"]);
  // Mordida y comestible no aplican en Cafetería.
  assert.deepEqual(normalizeTraits(["MORDIDA", "PREPARADO", "COMESTIBLE"], "CAFE"), ["PREPARADO"]);
  assert.deepEqual(normalizeTraits(undefined, "CAFE"), []);
});

test("resumen de lo que pide una categoría", () => {
  assert.equal(traitsSummary([]), "Solo nombre, precio y existencias");
  assert.equal(traitsSummary(["TALLA", "COLOR"]), "Talla · Color");
  assert.equal(traitsSummary(["TALLA", "MEDIDAS", "COLOR"]), "Talla · Medidas de ropa · Color");
});

test("Talla, Medidas de ropa y Tamaño son casillas separadas y van en orden", () => {
  assert.deepEqual(normalizeTraits(["COLOR", "TAMANO", "MEDIDAS", "TALLA"], "PET_SHOP"), ["TALLA", "MEDIDAS", "TAMANO", "COLOR"]);
  assert.deepEqual(normalizeTraits(["TAMANO"], "CAFE"), ["TAMANO"]);
});
