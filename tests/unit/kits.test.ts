import { test } from "node:test";
import assert from "node:assert/strict";
import { describeKitComponents, kitAvailability, kitSavings, parseKitComponents, pieceDemand } from "../../lib/kits-shared";

test("parseKitComponents valida cantidades, repetidos y mínimo de piezas", () => {
  assert.deepEqual(parseKitComponents([{ variantId: "a", quantity: 2 }]), [{ variantId: "a", quantity: 2 }]);
  assert.deepEqual(
    parseKitComponents([
      { variantId: "a", quantity: 1 },
      { variantId: "b", quantity: 1 },
    ]).length,
    2
  );
  assert.throws(() => parseKitComponents([]), /Agrega las piezas/);
  assert.throws(() => parseKitComponents([{ variantId: "a", quantity: 1 }]), /al menos 2 piezas/);
  assert.throws(() => parseKitComponents([{ variantId: "a", quantity: 0 }]), /de 1 a 20/);
  assert.throws(() => parseKitComponents([{ variantId: "a", quantity: 1.5 }]), /de 1 a 20/);
  assert.throws(
    () =>
      parseKitComponents([
        { variantId: "a", quantity: 1 },
        { variantId: "a", quantity: 1 },
      ]),
    /repetida/
  );
  assert.throws(() => parseKitComponents(Array.from({ length: 11 }, (_, i) => ({ variantId: `v${i}`, quantity: 1 }))), /hasta 10/);
});

test("kitAvailability: la pieza que alcance para menos kits", () => {
  assert.equal(
    kitAvailability([
      { quantity: 2, available: 7 },
      { quantity: 1, available: 5 },
    ]),
    3
  );
  assert.equal(kitAvailability([{ quantity: 1, available: -2 }]), 0);
  assert.equal(kitAvailability([]), 0);
});

test("kitSavings compara con comprar las piezas sueltas", () => {
  assert.deepEqual(
    kitSavings(400, [
      { quantity: 2, price: 150 },
      { quantity: 1, price: 180 },
    ]),
    { separate: 480, savings: 80, percent: 17 }
  );
  assert.deepEqual(kitSavings(100, []), { separate: 0, savings: -100, percent: 0 });
});

test("describeKitComponents y pieceDemand", () => {
  assert.equal(
    describeKitComponents([
      { quantity: 2, label: "Collar" },
      { quantity: 1, label: "Correa" },
    ]),
    "2 × Collar · Correa"
  );
  const kits = new Map([["kit", [{ componentVariantId: "collar", quantity: 2 }, { componentVariantId: "correa", quantity: 1 }]]]);
  const demand = pieceDemand(
    [
      { variantId: "kit", quantity: 2 },
      { variantId: "collar", quantity: 1 },
    ],
    kits
  );
  assert.deepEqual([...demand.entries()].sort(), [
    ["collar", 5],
    ["correa", 2],
  ]);
});
