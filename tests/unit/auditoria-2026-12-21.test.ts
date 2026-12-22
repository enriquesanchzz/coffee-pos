import { test } from "node:test";
import assert from "node:assert/strict";
import { buildOrderPriceCaps, takeOrderPrice } from "../../lib/online-order-price";
import { describePieceShortage } from "../../lib/stock";

// Auditoría 21/12/2026 (docs/auditoria-2026-12-21.md).

test("pedido en línea: si el precio subió se cobra el del pedido; si bajó, el nuevo", () => {
  const caps = buildOrderPriceCaps([
    { productVariantId: "collar", unitPrice: 150, quantity: 2 },
    { productVariantId: "correa", unitPrice: 200, quantity: 1 },
  ]);
  // Subió de 150 a 180: se respeta 150.
  assert.equal(takeOrderPrice(caps, "collar", 2, 180, true), 150);
  // Bajó de 200 a 170: se cobra 170.
  assert.equal(takeOrderPrice(caps, "correa", 1, 170, true), 170);
  // Variante que no es del pedido: precio actual.
  assert.equal(takeOrderPrice(caps, "otra", 1, 99, true), 99);
  // Sin pedido: precio actual.
  assert.equal(takeOrderPrice(null, "collar", 1, 180, true), 180);
});

test("pedido en línea: las piezas del pedido se usan una vez", () => {
  const caps = buildOrderPriceCaps([{ productVariantId: "collar", unitPrice: 150, quantity: 2 }]);
  // Más piezas de las pedidas en una línea: precio actual completo.
  assert.equal(takeOrderPrice(caps, "collar", 3, 180, true), 180);
  assert.equal(takeOrderPrice(caps, "collar", 1, 180, true), 150);
  assert.equal(takeOrderPrice(caps, "collar", 1, 180, true), 150);
  // Ya se usaron las 2 del pedido.
  assert.equal(takeOrderPrice(caps, "collar", 1, 180, true), 180);
});

test("pedido en línea: una línea con extras o modificadores no toma el precio del pedido", () => {
  const caps = buildOrderPriceCaps([{ productVariantId: "collar", unitPrice: 150, quantity: 1 }]);
  assert.equal(takeOrderPrice(caps, "collar", 1, 180, false), 180);
  assert.equal(caps.get("collar")?.remaining, 1);
});

test("pedido en línea: variante repetida suma piezas y se queda con el precio menor", () => {
  const caps = buildOrderPriceCaps([
    { productVariantId: "collar", unitPrice: 150, quantity: 1 },
    { productVariantId: "collar", unitPrice: 140, quantity: 1 },
  ]);
  assert.deepEqual(caps.get("collar"), { price: 140, remaining: 2 });
});

test("piezas de Pet Shop que no alcanzan: menciona las apartadas por pedidos en línea", () => {
  assert.equal(describePieceShortage({ productName: "Collar", available: 0 }), "Collar (ya no hay)");
  assert.equal(describePieceShortage({ productName: "Collar", available: 2 }), "Collar (quedan 2)");
  assert.equal(
    describePieceShortage({ productName: "Collar", available: 0, reserved: 1 }),
    "Collar (ya no hay; 1 apartada para pedidos en línea)"
  );
  assert.equal(
    describePieceShortage({ productName: "Collar", available: 1, reserved: 3 }),
    "Collar (quedan 1; 3 apartadas para pedidos en línea)"
  );
});
