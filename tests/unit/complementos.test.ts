import { test } from "node:test";
import assert from "node:assert/strict";
import { coPurchaseCounts, pickComplements } from "../../lib/complements-shared";

test("complementos: cuenta pares por compra, sin repetir dentro de la misma", () => {
  const pairs = coPurchaseCounts([["a", "b", "b"], ["a", "b"], ["a", "c"], ["d"]]);
  assert.equal(pairs.get("a")?.get("b"), 2);
  assert.equal(pairs.get("b")?.get("a"), 2);
  assert.equal(pairs.get("a")?.get("c"), 1);
  assert.equal(pairs.has("d"), false);
});

test("complementos: primero comprados juntos, luego lo más vendido de la categoría", () => {
  const pairs = coPurchaseCounts([
    ["croq", "plato"],
    ["croq", "plato"],
    ["croq", "plato"],
    ["croq", "premio"],
    ["croq", "premio"],
    ["croq", "collar"], // solo una vez: no cuenta
    ["croq", "agotado"],
    ["croq", "agotado"],
  ]);
  const candidates = [
    { id: "croq", categoryKey: "alimento", sold: 50, available: true },
    { id: "plato", categoryKey: "accesorios", sold: 5, available: true },
    { id: "premio", categoryKey: "alimento", sold: 20, available: true },
    { id: "collar", categoryKey: "accesorios", sold: 30, available: true },
    { id: "agotado", categoryKey: "alimento", sold: 99, available: false },
    { id: "lata", categoryKey: "alimento", sold: 8, available: true },
    { id: "arena", categoryKey: "alimento", sold: 0, available: true },
  ];
  assert.deepEqual(pickComplements({ forIds: ["croq"], pairs, candidates, limit: 4 }), ["plato", "premio", "lata"]);
  assert.deepEqual(pickComplements({ forIds: ["croq"], pairs, candidates, limit: 1 }), ["plato"]);
  // Lo que ya lleva no se sugiere.
  // (con "plato" también cuenta su categoría: accesorios.)
  assert.deepEqual(pickComplements({ forIds: ["croq", "plato"], pairs, candidates, limit: 2 }), ["premio", "collar"]);
  // Sin historial: lo más vendido de su categoría.
  assert.deepEqual(pickComplements({ forIds: ["lata"], pairs: new Map(), candidates, limit: 4 }), ["croq", "premio"]);
});
