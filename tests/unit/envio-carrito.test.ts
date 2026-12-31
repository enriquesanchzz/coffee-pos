import { test } from "node:test";
import assert from "node:assert/strict";
import { cartShipping, deliveryFeeFor, freeDeliveryProgress } from "../../lib/delivery-zones-shared";

const one = { enabled: true, zones: [{ fee: 35, freeFrom: 1200 }] };

test("carrito: una zona, total con envío y gratis al llegar al mínimo", () => {
  assert.deepEqual(cartShipping(990, one), { label: "Total con envío", fee: 35 });
  assert.deepEqual(cartShipping(1200, one), { label: "Total con envío", fee: 0 });
  assert.equal(cartShipping(1199.99, one).fee, deliveryFeeFor(1199.99, 35, 1200));
});

test("carrito: zonas de precio distinto, total sin envío; gratis en todas, con envío", () => {
  const zones = [
    { fee: 35, freeFrom: 500 },
    { fee: 60, freeFrom: 800 },
  ];
  assert.deepEqual(cartShipping(100, { enabled: true, zones }), { label: "Total sin envío", fee: 0 });
  assert.equal(cartShipping(600, { enabled: true, zones }).label, "Total sin envío");
  assert.deepEqual(cartShipping(800, { enabled: true, zones }), { label: "Total con envío", fee: 0 });
  assert.equal(cartShipping(100, { enabled: true, zones: [] }).label, "Total sin envío");
  assert.deepEqual(cartShipping(100, { enabled: false, zones }), { label: "Total", fee: 0 });
});

test("barra de envío: cuánto falta, y '¡Envío gratis!' solo si de verdad llega", () => {
  const p = freeDeliveryProgress(990, one)!;
  assert.equal(p.text, "Envío $35. Con $210 más, es gratis");
  assert.equal(p.done, false);
  assert.equal(p.fraction, 0.825);
  assert.equal(freeDeliveryProgress(1199.99, one)!.done, false);
  assert.deepEqual(freeDeliveryProgress(1200, one), { done: true, missing: 0, fraction: 1, text: "¡Envío gratis!" });
});

test("barra de envío: con varias zonas cuenta el mínimo más alto", () => {
  const zones = [
    { fee: 35, freeFrom: 500 },
    { fee: 60, freeFrom: 800 },
  ];
  assert.equal(freeDeliveryProgress(500, { enabled: true, zones })!.text, "Con $300 más, tu envío es gratis");
  assert.equal(freeDeliveryProgress(800, { enabled: true, zones })!.done, true);
});

test("barra de envío: sin envío gratis configurado no se muestra", () => {
  assert.equal(freeDeliveryProgress(100, { enabled: true, zones: [{ fee: 35, freeFrom: null }] }), null);
  assert.equal(freeDeliveryProgress(100, { enabled: true, zones: [{ fee: 0, freeFrom: null }] }), null);
  assert.equal(freeDeliveryProgress(100, { ...one, enabled: false }), null);
  // Una zona que nunca es gratis: no se promete.
  assert.equal(freeDeliveryProgress(900, { enabled: true, zones: [...one.zones, { fee: 80, freeFrom: null }] }), null);
});
