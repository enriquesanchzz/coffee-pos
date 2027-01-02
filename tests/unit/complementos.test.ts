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

test("complementos: solo lo que de verdad se compra junto", () => {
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
    { id: "croq", sold: 50, available: true },
    { id: "plato", sold: 5, available: true },
    { id: "premio", sold: 20, available: true },
    { id: "collar", sold: 30, available: true },
    { id: "agotado", sold: 99, available: false },
    { id: "lata", sold: 8, available: true },
    { id: "arena", sold: 0, available: true },
  ];
  assert.deepEqual(pickComplements({ forIds: ["croq"], pairs, candidates, limit: 4 }), ["plato", "premio"]);
  assert.deepEqual(pickComplements({ forIds: ["croq"], pairs, candidates, limit: 1 }), ["plato"]);
  // Lo que ya lleva no se sugiere.
  assert.deepEqual(pickComplements({ forIds: ["croq", "plato"], pairs, candidates, limit: 2 }), ["premio"]);
  // Sin historial no se rellena: salía lo mismo en todos los productos.
  assert.deepEqual(pickComplements({ forIds: ["lata"], pairs: new Map(), candidates, limit: 4 }), []);
});

test("complementos: los elegidos a mano van primero y en su orden", () => {
  const pairs = coPurchaseCounts([["croq", "plato"], ["croq", "plato"]]);
  const candidates = [
    { id: "croq", sold: 1, available: true },
    { id: "plato", sold: 9, available: true },
    { id: "lata", sold: 0, available: true },
    { id: "cama", sold: 0, available: true },
    { id: "agotado", sold: 0, available: false },
  ];
  const pick = (manual: string[], limit = 4) => pickComplements({ forIds: ["croq"], manual, pairs, candidates, limit });
  assert.deepEqual(pick(["lata", "cama"]), ["lata", "cama", "plato"]);
  assert.deepEqual(pick(["lata"], 1), ["lata"]);
  // Agotado, borrado o él mismo: se salta. Repetido: una sola vez.
  assert.deepEqual(pick(["agotado", "borrado", "croq", "plato"]), ["plato"]);
});
