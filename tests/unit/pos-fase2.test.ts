// Rediseño UX del POS, fase 2: redondeo de precios calculados, piezas
// únicas de Pet Shop, chip de lealtad y QR de "Mi tarjeta".
import "./setup-local-storage";

import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { roundPrice, isValidRoundingStep } from "@/lib/price-rounding";
import { cardCodeFromScan, loyaltyChipText, piecesLabel } from "@/lib/pos-quick";
import { useCartStore } from "@/components/pos/cart-store";

test("redondeo: al peso más cercano, en centavos exactos", () => {
  assert.equal(roundPrice(2.88), 3);
  assert.equal(roundPrice(1.44), 1);
  assert.equal(roundPrice(1.5), 2);
  assert.equal(roundPrice(26.67), 27);
  assert.equal(roundPrice(12), 12);
  // Una leche casi igual a la base queda sin cargo…
  assert.equal(roundPrice(0.36), 0);
  // …pero un extra con costo nunca sale gratis.
  assert.equal(roundPrice(0.36, 1, true), 1);
  assert.equal(roundPrice(0, 1, true), 0);
  assert.equal(roundPrice(-3), 0);
});

test("redondeo: a $0.50 y pasos inválidos caen en $1", () => {
  assert.equal(roundPrice(2.88, 0.5), 3);
  assert.equal(roundPrice(1.44, 0.5), 1.5);
  assert.equal(roundPrice(0.2, 0.5, true), 0.5);
  assert.equal(roundPrice(2.6, 0.25), 3);
  assert.equal(isValidRoundingStep(0.5), true);
  assert.equal(isValidRoundingStep(0.25), false);
});

test("piezas: 'Pieza única' y 'Quedan N' solo cuando son pocas", () => {
  assert.equal(piecesLabel(1), "Pieza única");
  assert.equal(piecesLabel(3), "Quedan 3");
  assert.equal(piecesLabel(5), "Quedan 5");
  assert.equal(piecesLabel(6), null);
  assert.equal(piecesLabel(0), null);
  assert.equal(piecesLabel(null), null);
});

test("chip de lealtad: un programa con nivel, o varios en corto", () => {
  assert.equal(loyaltyChipText(null), null);
  assert.equal(
    loyaltyChipText({ programs: [{ program: "CAFE", label: "Cafetería", points: 0, tier: null }], coupons: 1 }),
    null
  );
  assert.equal(
    loyaltyChipText({ programs: [{ program: "GLOBAL", label: "General", points: 120, tier: "Oro" }], coupons: 0 }),
    "120 pts · Oro"
  );
  assert.equal(
    loyaltyChipText({
      programs: [
        { program: "CAFE", label: "Cafetería", points: 120, tier: "Oro" },
        { program: "PET_SHOP", label: "Pet Shop", points: 30, tier: null },
      ],
      coupons: 2,
    }),
    "Café 120 · Pet 30"
  );
});

test("QR de Mi tarjeta: el código tal cual o sacado de un enlace", () => {
  assert.equal(cardCodeFromScan("  cmwx1wgh2000jvqp2g9o4a0cc "), "cmwx1wgh2000jvqp2g9o4a0cc");
  assert.equal(cardCodeFromScan("https://patadeperro.club/lealtad/cmwx1wgh2000jvqp2g9o4a0cc?nuevo=1"), "cmwx1wgh2000jvqp2g9o4a0cc");
  assert.equal(cardCodeFromScan("Ana López"), "Ana López");
});

const s = () => useCartStore.getState();
const toy = (over: Record<string, unknown> = {}) => ({
  productVariantId: "pelota-unica",
  productName: "Pelota",
  variantName: "Única",
  imageUrl: null,
  unitBasePrice: 89,
  modifiers: [],
  extraIngredients: [],
  notes: "",
  businessUnit: "PET_SHOP" as const,
  maxQuantity: 1,
  ...over,
});

beforeEach(() => {
  useCartStore.setState({ lines: [], ownerKey: null, onlineOrder: null, activeTabId: null });
});

test("carrito: una pieza única no pasa de 1 ni con + ni agregándola otra vez", () => {
  s().addLine(toy());
  s().addLine(toy());
  assert.equal(s().lines[0].quantity, 1);
  s().incrementLine(s().lines[0].lineId);
  assert.equal(s().lines[0].quantity, 1);
  assert.equal(s().lines[0].businessUnit, "PET_SHOP");
});

test("carrito: con 3 piezas se detiene en 3; sin existencias no se agrega", () => {
  s().addLine(toy({ maxQuantity: 3, quantity: 2 }));
  s().incrementLine(s().lines[0].lineId);
  s().incrementLine(s().lines[0].lineId);
  assert.equal(s().lines[0].quantity, 3);
  useCartStore.setState({ lines: [] });
  s().addLine(toy({ maxQuantity: 0 }));
  assert.equal(s().lines.length, 0);
});
