import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cleanPropertyValues,
  duplicateCombination,
  legacyFields,
  normalizeProperties,
  variantNameFromValues,
} from "../../lib/variant-properties-shared";

test("propiedades: limpias, sin repetir y hasta 2", () => {
  assert.deepEqual(normalizeProperties(["  aroma ", "Tamaño", ""]), ["Aroma", "Tamaño"]);
  assert.deepEqual(normalizeProperties(["Tamaño", "tamano"]), ["Tamaño"]);
  assert.throws(() => normalizeProperties(["Color", "Tamaño", "Aroma"]), /hasta 2/);
});

test("valores de la variante y su nombre", () => {
  assert.deepEqual(cleanPropertyValues(["Color", "Tamaño"], [" Rojo ", "Chico"]), ["Rojo", "Chico"]);
  assert.throws(() => cleanPropertyValues(["Color", "Tamaño"], ["Rojo", ""], "Variante 2"), /Variante 2: captura tamaño/);
  assert.equal(variantNameFromValues(["Rojo", "Chico"]), "Rojo · Chico");
});

test("talla y color también van a sus campos de la tienda", () => {
  assert.deepEqual(legacyFields(["Talla", "Color"], ["M", "Negro"]), { size: "M", color: "Negro" });
  assert.deepEqual(legacyFields(["Aroma"], ["Lavanda"]), {});
});

test("combinaciones repetidas", () => {
  assert.equal(duplicateCombination([["Rojo", "Chico"], ["rojo", "chico"]]), "rojo · chico");
  assert.equal(duplicateCombination([["Rojo", "Chico"], ["Rojo", "Grande"]]), null);
});
