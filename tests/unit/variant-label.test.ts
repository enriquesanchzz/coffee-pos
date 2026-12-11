import { test } from "node:test";
import assert from "node:assert/strict";
import { variantLabel } from "../../lib/variant-label";
import { saleFolio } from "../../lib/folio";

// Auditoría dic 2026: la línea del carrito y el ticket llevan la temperatura.
test("variantLabel agrega la temperatura al tamaño", () => {
  assert.equal(variantLabel("Grande", "CALIENTE"), "Grande · Caliente");
  assert.equal(variantLabel("Chico", "FRIO"), "Chico · Frío");
  assert.equal(variantLabel("", "FRAPPE"), "Frappé");
});

test("variantLabel no repite la temperatura si el nombre ya la trae", () => {
  assert.equal(variantLabel("Chico Caliente", "CALIENTE"), "Chico Caliente");
  assert.equal(variantLabel("Grande frio", "FRIO"), "Grande frio");
});

test("variantLabel sin temperatura deja el nombre igual", () => {
  assert.equal(variantLabel("M", null), "M");
  assert.equal(variantLabel("M", undefined), "M");
});

test("saleFolio usa los últimos 8 caracteres en mayúsculas", () => {
  assert.equal(saleFolio("cmabcdefgh12345xyz"), "12345XYZ");
  assert.equal(saleFolio("clx0000abcd1234"), "ABCD1234");
});
