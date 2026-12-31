import { test } from "node:test";
import assert from "node:assert/strict";
import { abonoError, daysLeft, dueDateFrom, firstPaymentFor, isLayawayLine, minFirstPayment, remainingBalance } from "../../lib/layaways-shared";

test("primer abono mínimo y saldo", () => {
  assert.equal(minFirstPayment(999), 99.9);
  assert.equal(minFirstPayment(1000.05), 100.01);
  assert.equal(remainingBalance(500, 120.5), 379.5);
  assert.equal(remainingBalance(500, 600), 0);
});

test("validación de abonos", () => {
  assert.equal(abonoError({ amount: 50, total: 1000, paid: 0, first: true }), "El anticipo mínimo es $100.00.");
  assert.equal(abonoError({ amount: 41.89, total: 419, paid: 0, first: true }), "El anticipo mínimo es $41.90.");
  assert.equal(abonoError({ amount: 419, total: 419, paid: 0, first: true }), "Cubre el total: mejor cóbralo.");
  assert.equal(abonoError({ amount: 418.99, total: 419, paid: 0, first: true }), null);
  assert.equal(abonoError({ amount: 100, total: 1000, paid: 0, first: true }), null);
  assert.equal(abonoError({ amount: 10, total: 1000, paid: 100, first: false }), null);
  assert.match(abonoError({ amount: 901, total: 1000, paid: 100, first: false }) ?? "", /pasa de lo que resta/);
  assert.equal(abonoError({ amount: 900, total: 1000, paid: 100, first: false }), null);
  assert.equal(abonoError({ amount: 0, total: 1000, paid: 0, first: false }), "El abono debe ser mayor a cero.");
  assert.equal(abonoError({ amount: 10.005, total: 1000, paid: 0, first: false }), "El abono va en pesos y centavos.");
});

test("botones de anticipo: 10% es el mínimo exacto", () => {
  assert.equal(firstPaymentFor(419, 10), 41.9);
  assert.equal(firstPaymentFor(1000.05, 10), minFirstPayment(1000.05));
  assert.equal(firstPaymentFor(419, 20), 83.8);
  assert.equal(firstPaymentFor(33.33, 50), 16.67);
});

test("solo se apartan piezas de Pet Shop con existencias", () => {
  const line = { businessUnit: "PET_SHOP", maxQuantity: 3, modifiers: [], extraIngredients: [] };
  assert.equal(isLayawayLine(line), true);
  assert.equal(isLayawayLine({ ...line, businessUnit: "CAFE" }), false);
  // Cargo por envío: es de Pet Shop, pero no lleva inventario.
  assert.equal(isLayawayLine({ ...line, maxQuantity: null }), false);
  assert.equal(isLayawayLine({ ...line, modifiers: [{}] }), false);
});

test("vencimiento", () => {
  const start = new Date("2026-12-01T12:00:00Z");
  const due = dueDateFrom(start, 30);
  assert.equal(due.toISOString(), "2026-12-31T12:00:00.000Z");
  assert.equal(daysLeft(due, new Date("2026-12-30T12:00:00Z")), 1);
  assert.equal(daysLeft(due, new Date("2027-01-02T12:00:00Z")), -2);
});
