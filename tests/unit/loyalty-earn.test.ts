import { test } from "node:test";
import assert from "node:assert/strict";
import { earnRuleLabel, earnRuleProblem, earnRuleSentence, pointsFor, pointsForSplit } from "../../lib/loyalty-earn";

test("1 punto por cada $X: solo bloques completos", () => {
  const rule = { method: "POR_MONTO" as const, value: 20 };
  assert.equal(pointsFor(199.99, rule), 9);
  assert.equal(pointsFor(200, rule), 10);
  assert.equal(pointsFor(0, rule), 0);
  assert.equal(pointsFor(-50, rule), 0);
  // Con centavos en la regla.
  assert.equal(pointsFor(100, { method: "POR_MONTO", value: 33.33 }), 3);
});

test("% de la compra en puntos", () => {
  assert.equal(pointsFor(200, { method: "PORCENTAJE", value: 5 }), 10);
  assert.equal(pointsFor(99.99, { method: "PORCENTAJE", value: 10 }), 9);
  assert.equal(pointsFor(300, { method: "PORCENTAJE", value: 2.5 }), 7);
  assert.equal(pointsFor(500, { method: "PORCENTAJE", value: 0 }), 0);
  // 10 × (0.1 + 0.2) = 2.9999… en flotante: en centavos no pierde el punto.
  assert.equal(pointsFor(10 * (0.1 + 0.2), { method: "PORCENTAJE", value: 100 }), 3);
});

test("cada negocio con su regla; GLOBAL es la suma", () => {
  const points = pointsForSplit(
    { CAFE: 200, PET_SHOP: 300 },
    { CAFE: { method: "POR_MONTO", value: 25 }, PET_SHOP: { method: "PORCENTAJE", value: 1 } }
  );
  assert.deepEqual(points, { CAFE: 8, PET_SHOP: 3, GLOBAL: 11 });
});

test("validación y textos de la regla", () => {
  assert.equal(earnRuleProblem({ method: "POR_MONTO", value: 20 }, "Cafetería"), null);
  assert.match(earnRuleProblem({ method: "POR_MONTO", value: 0 }, "Cafetería")!, /entre \$1/);
  assert.match(earnRuleProblem({ method: "PORCENTAJE", value: 150 }, "Pet Shop")!, /entre 0% y 100%/);
  assert.match(earnRuleProblem({ method: "PORCENTAJE", value: 1.234 }, "Pet Shop")!, /dos decimales/);
  assert.match(earnRuleProblem({ method: "PORCENTAJE", value: Number.NaN }, "Pet Shop")!, /porcentaje/);
  assert.match(earnRuleProblem({ method: "OTRO", value: 1 }, "Pet Shop")!, /elige/);
  assert.equal(earnRuleLabel({ method: "POR_MONTO", value: 20 }), "1 punto por cada $20");
  assert.equal(earnRuleLabel({ method: "PORCENTAJE", value: 2.5 }), "2.50% en puntos");
});

test("la regla dicha al cliente: porcentaje, por monto y sin puntos", () => {
  assert.equal(earnRuleSentence({ method: "PORCENTAJE", value: 2 }), "El 2% de cada compra se vuelve puntos.");
  assert.equal(earnRuleSentence({ method: "POR_MONTO", value: 20 }), "1 punto por cada $20.");
  assert.equal(earnRuleSentence({ method: "PORCENTAJE", value: 0 }), null);
});
