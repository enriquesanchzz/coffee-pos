import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanPropertyValues, duplicateCombination, legacyFields, normalizeProperties, variantNameFromValues, remapPropertyValues, seedPropertyValue } from "../../lib/variant-properties-shared";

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

test("al cambiar las propiedades, cada valor sigue a su propiedad", () => {
  assert.deepEqual(remapPropertyValues(["Talla", "Color"], ["Color", "Aroma"], ["M", "Rojo"]), ["Rojo", ""]);
  assert.deepEqual(remapPropertyValues(["Talla", "Color"], ["Color", "Talla"], ["M", "Rojo"]), ["Rojo", "M"]);
  assert.deepEqual(remapPropertyValues(["Tamaño"], ["tamano"], ["Chico"]), ["Chico"]);
  assert.deepEqual(remapPropertyValues(["Talla"], [], ["M"]), []);
});

test("Talla y Color nuevas arrancan con lo que ya tenía la variante", () => {
  assert.equal(seedPropertyValue("Talla", { size: "M", color: "Negro" }), "M");
  assert.equal(seedPropertyValue("color", { size: "M", color: "Negro" }), "Negro");
  assert.equal(seedPropertyValue("Aroma", { size: "M", color: "Negro" }), "");
  assert.equal(seedPropertyValue("Talla", { size: null }), "");
});
