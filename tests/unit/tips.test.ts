import { test } from "node:test";
import assert from "node:assert/strict";
import { cafeShare, cafeTipBase, hasCafeLines, isHighTip, tipForPercent, type TipLine } from "@/lib/tips";

// Propina solo sobre cafetería, después de descuentos (rediseño, fase 5).

const line = (unit: TipLine["unit"], amount: number, extra: Partial<TipLine> = {}): TipLine => ({
  unit,
  amount,
  productVariantId: null,
  discountable: true,
  ...extra,
});
const cafe = line("CAFE", 27);
const pet = line("PET_SHOP", 419);

test("solo café: toda la cuenta", () => {
  assert.equal(cafeTipBase([line("CAFE", 100)]), 100);
  assert.equal(tipForPercent(100, 15), 15);
});

test("solo Pet Shop: sin base ni propina", () => {
  assert.equal(hasCafeLines([pet]), false);
  assert.equal(cafeTipBase([pet]), 0);
});

test("mixta: $27 de café y $419 de Pet Shop al 10% son $3", () => {
  const base = cafeTipBase([cafe, pet]);
  assert.equal(base, 27);
  assert.equal(tipForPercent(base, 10), 3);
});

test("mixta con descuento: se reparte según a qué aplicó", () => {
  const lines = [line("CAFE", 100), line("PET_SHOP", 300)];
  // Manual o cupón general de $40: a cafetería le toca una cuarta parte.
  assert.equal(cafeTipBase(lines, { amount: 40 }), 90);
  assert.equal(cafeTipBase(lines, { amount: 40, scope: { businessUnit: "CAFE", productVariantId: null } }), 60);
  assert.equal(cafeTipBase(lines, { amount: 40, scope: { businessUnit: "PET_SHOP", productVariantId: null } }), 100);
  // Producto gratis.
  const latte = [line("CAFE", 60, { productVariantId: "latte" }), line("CAFE", 40), line("PET_SHOP", 300)];
  assert.equal(cafeTipBase(latte, { amount: 60, scope: { businessUnit: null, productVariantId: "latte" } }), 40);
  // Lo que ya trae promoción no recibe el descuento.
  assert.equal(cafeTipBase([line("CAFE", 100, { discountable: false }), line("PET_SHOP", 300)], { amount: 40 }), 100);
  // Puntos: cada negocio paga con los suyos.
  assert.equal(cafeTipBase(lines, { amount: 25, points: { CAFE: 5, PET_SHOP: 20 } }), 95);
});

test("el envío no cuenta como cafetería", () => {
  const shipping = line("CAFE", 50, { isDelivery: true });
  assert.equal(hasCafeLines([shipping, pet]), false);
  assert.equal(cafeTipBase([cafe, shipping]), 27);
});

test("cuenta al 100% de descuento: base cero", () => {
  assert.equal(cafeTipBase([cafe], { amount: 27 }), 0);
  assert.equal(tipForPercent(0, 20), 0);
});

test("dividida: a cada quien su parte de cafetería", () => {
  assert.equal(cafeShare(100, 200, 400), 50);
  assert.equal(cafeShare(100, 400, 400), 100);
  assert.equal(cafeShare(100, 100, 400) + cafeShare(100, 300, 400), 100);
  assert.equal(cafeShare(100, 0, 400), 0);
  assert.equal(cafeShare(100, 50, 0), 0);
});

test("propina alta se compara con lo de cafetería", () => {
  assert.equal(isHighTip(20, 27, 50), true);
  assert.equal(isHighTip(13, 27, 50), false);
  assert.equal(isHighTip(0, 0, 50), false);
});
