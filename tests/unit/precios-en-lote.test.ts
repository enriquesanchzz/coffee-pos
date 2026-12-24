import { test } from "node:test";
import assert from "node:assert/strict";
import { applyPriceRule, describePriceRule, parsePriceRule, roundTo } from "../../lib/bulk-prices-shared";

test("redondeos", () => {
  assert.equal(roundTo(152.4, "NINGUNO"), 152.4);
  assert.equal(roundTo(0.1, "NINGUNO"), 0.5);
  assert.equal(roundTo(152.5, "PESO"), 153);
  assert.equal(roundTo(0.2, "PESO"), 1);
  assert.equal(roundTo(152, "CINCO"), 150);
  assert.equal(roundTo(152.5, "CINCO"), 155);
  assert.equal(roundTo(1, "CINCO"), 5);
  assert.equal(roundTo(152, "NUEVE"), 149);
  assert.equal(roundTo(156, "NUEVE"), 159);
  assert.equal(roundTo(154, "NUEVE"), 159);
  assert.equal(roundTo(4, "NUEVE"), 9);
  assert.equal(roundTo(1003, "NUEVE"), 999);
});

test("reglas", () => {
  assert.equal(applyPriceRule(100, { mode: "PORCENTAJE", value: 10, rounding: "NINGUNO" }), 110);
  assert.equal(applyPriceRule(135, { mode: "PORCENTAJE", value: 10, rounding: "NUEVE" }), 149);
  assert.equal(applyPriceRule(99.9, { mode: "PORCENTAJE", value: 7, rounding: "NINGUNO" }), 106.89);
  assert.equal(applyPriceRule(100, { mode: "PORCENTAJE", value: -15, rounding: "PESO" }), 85);
  assert.equal(applyPriceRule(100, { mode: "MONTO", value: -15, rounding: "NINGUNO" }), 85);
  assert.equal(applyPriceRule(10, { mode: "MONTO", value: -15, rounding: "NINGUNO" }), 0.5);
  assert.equal(applyPriceRule(100, { mode: "FIJO", value: 79, rounding: "NINGUNO" }), 79);
});

test("validación de la regla", () => {
  assert.deepEqual(parsePriceRule({ mode: "PORCENTAJE", value: "7,5", rounding: "PESO" }), { mode: "PORCENTAJE", value: 7.5, rounding: "PESO" });
  assert.throws(() => parsePriceRule({ mode: "PORCENTAJE", value: 0 }), /no puede ser 0/);
  assert.throws(() => parsePriceRule({ mode: "PORCENTAJE", value: -95 }), /-90%/);
  assert.throws(() => parsePriceRule({ mode: "MONTO", value: 0 }), /\$0/);
  assert.throws(() => parsePriceRule({ mode: "FIJO", value: -1 }), /mayor a \$0/);
  assert.throws(() => parsePriceRule({ mode: "OTRO", value: 1 }), /cómo cambiar/);
  assert.throws(() => parsePriceRule({ mode: "MONTO", value: "abc" }), /número/);
  assert.throws(() => parsePriceRule({ mode: "MONTO", value: 5, rounding: "X" }), /redondeo/);
});

test("descripción", () => {
  assert.equal(describePriceRule({ mode: "PORCENTAJE", value: 10, rounding: "NUEVE" }), "+10% · terminación en 9");
  assert.equal(describePriceRule({ mode: "MONTO", value: -15, rounding: "NINGUNO" }), "−$15");
  assert.equal(describePriceRule({ mode: "FIJO", value: 99.5, rounding: "NINGUNO" }), "Precio fijo $99.50");
});
