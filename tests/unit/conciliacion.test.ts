import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildDayRows,
  dayStatus,
  feePercent,
  isReconciledMethod,
  reconciliationDifference,
  summarizeRows,
} from "../../lib/reconciliation-shared";

test("diferencia = recibido + comisión − esperado, redondeada a centavos", () => {
  assert.equal(reconciliationDifference({ expected: 1000, received: 965.2, fee: 34.8 }), 0);
  assert.equal(reconciliationDifference({ expected: 1000, received: 900, fee: 30 }), -70);
  assert.equal(reconciliationDifference({ expected: 0.3, received: 0.1, fee: 0.2 }), 0);
});

test("estado del día", () => {
  assert.equal(dayStatus({ expected: 500, reconciliation: null }), "pendiente");
  assert.equal(dayStatus({ expected: 500, reconciliation: { expected: 500, received: 482.5, fee: 17.5 } }), "cuadra");
  assert.equal(dayStatus({ expected: 500, reconciliation: { expected: 500, received: 400, fee: 0 } }), "diferencia");
  // Una devolución posterior cambió lo esperado.
  assert.equal(dayStatus({ expected: 450, reconciliation: { expected: 500, received: 500, fee: 0 } }), "cambio");
});

test("buildDayRows junta cobros, reembolsos y conciliaciones guardadas", () => {
  const rows = buildDayRows(
    [
      { date: "2026-12-20", method: "TARJETA", charged: 1200, refunded: 200, payments: 10 },
      { date: "2026-12-21", method: "TARJETA", charged: 300, refunded: 0, payments: 3 },
      { date: "2026-12-21", method: "TRANSFERENCIA", charged: 150, refunded: 0, payments: 1 },
    ],
    [
      { date: "2026-12-20", method: "TARJETA", expected: 1000, received: 965, fee: 35, note: null, by: "Ana" },
      // Día sin cobros que quedó conciliado (p. ej. todo se anuló después).
      { date: "2026-12-19", method: "TARJETA", expected: 80, received: 80, fee: 0, note: null, by: "Ana" },
    ]
  );
  assert.deepEqual(
    rows.map((r) => [r.date, r.method, r.expected, r.status]),
    [
      ["2026-12-21", "TARJETA", 300, "pendiente"],
      ["2026-12-21", "TRANSFERENCIA", 150, "pendiente"],
      ["2026-12-20", "TARJETA", 1000, "cuadra"],
      ["2026-12-19", "TARJETA", 0, "cambio"],
    ]
  );

  const summary = summarizeRows(rows.filter((r) => r.method === "TARJETA"));
  assert.deepEqual(summary, {
    expected: 1300,
    received: 1045,
    reconciledExpected: 1080,
    fees: 35,
    difference: 80,
    pending: 1,
    withDifference: 1,
  });
});

test("porcentaje de comisión y métodos válidos", () => {
  assert.equal(feePercent(35, 1000), 3.5);
  assert.equal(feePercent(10, 0), 0);
  assert.ok(isReconciledMethod("TARJETA"));
  assert.ok(isReconciledMethod("TRANSFERENCIA"));
  assert.ok(!isReconciledMethod("EFECTIVO"));
  assert.ok(!isReconciledMethod("VALE"));
});
