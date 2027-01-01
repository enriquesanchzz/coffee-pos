import { test } from "node:test";
import assert from "node:assert/strict";
import { looksLikeBarcode } from "@/lib/barcode";
import { normalizePhoneMx } from "@/lib/validation";
import { stockStatusLabel } from "@/lib/stock-status";

// Auditoría del sistema 10/12/2026 — prioridad baja.
test("S9: una búsqueda con un número no parece código de barras", () => {
  assert.equal(looksLikeBarcode("latte2"), false);
  assert.equal(looksLikeBarcode("CHAI-12"), false);
  assert.equal(looksLikeBarcode("7501234567890"), true);
  assert.equal(looksLikeBarcode("123456"), true);
  assert.equal(looksLikeBarcode("AB-123456"), true);
});

test("S9: un código existente cuenta aunque tenga pocos dígitos", () => {
  const known = new Set(["PDP-12"]);
  assert.equal(looksLikeBarcode("pdp-12", (c) => known.has(c)), true);
  assert.equal(looksLikeBarcode("PDP-13", (c) => known.has(c)), false);
  assert.equal(looksLikeBarcode("con espacio 123456", () => true), false);
});

test("S10: acepta el +52 1 de los celulares", () => {
  assert.equal(normalizePhoneMx("+52 1 33 1234 5678"), "3312345678");
  assert.equal(normalizePhoneMx("521 33 1234 5678"), "3312345678");
  assert.equal(normalizePhoneMx("+52 (33) 1234-5678"), "3312345678");
  assert.equal(normalizePhoneMx("33 1234 5678"), "3312345678");
  assert.throws(() => normalizePhoneMx("+52 1 33 1234 56"), /10 dígitos/);
  assert.throws(() => normalizePhoneMx("2 33 1234 5678"), /10 dígitos/);
});

test("S6: etiqueta de existencia como en Inventario", () => {
  assert.equal(stockStatusLabel(-3), "Negativo");
  assert.equal(stockStatusLabel(0), "Sin existencias");
  assert.equal(stockStatusLabel(2), "Queda poco");
});
