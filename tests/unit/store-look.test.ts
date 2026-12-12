import { test } from "node:test";
import assert from "node:assert/strict";
import { cartTotal, categoryBadge, isSecondHand, piecesLabel, quickAddVariant, tintClass } from "../../lib/store-look";
import type { StoreProduct } from "../../lib/online-store";

function product(variants: StoreProduct["variants"]): StoreProduct {
  return { id: "p", name: "Pelota", imageUrl: null, images: [], description: null, category: "Juguetes", variants };
}

test("tintes rotan por posición", () => {
  assert.equal(tintClass(0), "bg-pdp-tint-1");
  assert.equal(tintClass(4), "bg-pdp-tint-5");
  assert.equal(tintClass(5), "bg-pdp-tint-1");
  assert.equal(tintClass(-1), "bg-pdp-tint-5");
});

test("segunda mano", () => {
  assert.equal(isSecondHand("Ropa de segunda mano"), true);
  assert.equal(isSecondHand("Juguetes"), false);
  assert.equal(categoryBadge("Ropa de segunda mano"), "Segunda mano");
  assert.equal(categoryBadge("Accesorios para perro"), "Accesorios para perro");
});

test("el + de la tarjeta solo con una presentación disponible", () => {
  assert.equal(quickAddVariant(product([{ id: "v", name: "Única", price: 99, available: 2 }]))?.id, "v");
  assert.equal(quickAddVariant(product([{ id: "v", name: "Única", price: 99, available: 0 }])), null);
  assert.equal(
    quickAddVariant(
      product([
        { id: "a", name: "Chica", price: 99, available: 2 },
        { id: "b", name: "Grande", price: 129, available: 2 },
      ])
    ),
    null
  );
});

test("total y piezas del carrito", () => {
  const prices = new Map([
    ["a", 129.5],
    ["b", 0.1],
  ]);
  assert.equal(cartTotal([{ variantId: "a", quantity: 2 }, { variantId: "b", quantity: 3 }], prices), 259.3);
  // Las que ya no se venden en línea no suman.
  assert.equal(cartTotal([{ variantId: "zz", quantity: 1 }], prices), 0);
  assert.equal(piecesLabel(1), "1 pieza");
  assert.equal(piecesLabel(3), "3 piezas");
});
