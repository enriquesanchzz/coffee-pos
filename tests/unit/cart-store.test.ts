// Pruebas unitarias del carrito del POS y utilidades (node:test + tsx).
// localStorage en memoria para que zustand/persist funcione en Node.
import "./setup-local-storage";

import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { useCartStore, lineUnitPrice, cartLineToSaleItemInput } from "@/components/pos/cart-store";
import { formatCurrency, toWhatsAppNumber, isValidEmail, pluralize, unitStep } from "@/lib/utils";
import { randomId } from "@/lib/id";
import { MAX_LINE_QUANTITY } from "@/lib/constants";

type LatteInput = Parameters<ReturnType<typeof useCartStore.getState>["addLine"]>[0];
const latte = (over: Partial<LatteInput> = {}): LatteInput => ({
  productVariantId: "latte-chico",
  productName: "Latte",
  variantName: "Chico",
  imageUrl: null,
  unitBasePrice: 43,
  modifiers: [{ modifierOptionId: "soya", name: "Soya", priceDelta: 2.88 }],
  extraIngredients: [],
  notes: "",
  ...over,
});

const s = () => useCartStore.getState();
beforeEach(() => {
  useCartStore.setState({ lines: [], ownerKey: null, onlineOrder: null, activeTabId: null });
});

test("U01 agrega una línea y calcula subtotal con modificador", () => {
  s().addLine(latte());
  assert.equal(s().lines.length, 1);
  assert.equal(s().subtotal(), 45.88);
});

test("U02 misma receta se agrupa sumando cantidad", () => {
  s().addLine(latte());
  s().addLine(latte({ quantity: 2 }));
  assert.equal(s().lines.length, 1);
  assert.equal(s().lines[0].quantity, 3);
});

test("U03 nota distinta NO se agrupa", () => {
  s().addLine(latte());
  s().addLine(latte({ notes: "extra caliente" }));
  assert.equal(s().lines.length, 2);
});

test("U04 orden de modificadores no afecta la agrupación", () => {
  const a = { modifierOptionId: "a", name: "A", priceDelta: 0 };
  const b = { modifierOptionId: "b", name: "B", priceDelta: 0 };
  s().addLine(latte({ modifiers: [a, b] }));
  s().addLine(latte({ modifiers: [b, a] }));
  assert.equal(s().lines.length, 1);
});

test("U05 decrementar a 0 elimina la línea", () => {
  s().addLine(latte());
  s().decrementLine(s().lines[0].lineId);
  assert.equal(s().lines.length, 0);
});

test("U06 restoreLine repone la línea sin duplicar", () => {
  s().addLine(latte({ quantity: 2 }));
  const line = s().lines[0];
  s().removeLine(line.lineId);
  s().restoreLine(line);
  s().restoreLine(line);
  assert.equal(s().lines.length, 1);
  assert.equal(s().lines[0].quantity, 2);
});

test("U07 claimCart de otro empleado/turno descarta el carrito", () => {
  s().claimCart("emp-ana:turno1");
  s().addLine(latte());
  s().claimCart("emp-ana:turno1");
  assert.equal(s().lines.length, 1, "mismo dueño conserva");
  s().claimCart("emp-luis:turno1");
  assert.equal(s().lines.length, 0, "otro dueño limpia");
});

test("U08 clear suelta el pedido en línea", () => {
  s().setOnlineOrder({ id: "o1", folio: "A1" });
  s().addLine(latte());
  s().clear();
  assert.equal(s().onlineOrder, null);
  assert.equal(s().lines.length, 0);
});

test("U09 subtotal exacto en centavos (antes acumulaba error de punto flotante)", () => {
  // 3 × Light (+0.36) sobre $43 → 130.08, más 0.10 y 0.20 → 130.38
  s().addLine(latte({ modifiers: [{ modifierOptionId: "l", name: "Light", priceDelta: 0.36 }], quantity: 3 }));
  s().addLine(latte({ productVariantId: "x", unitBasePrice: 0.1, modifiers: [], quantity: 1 }));
  s().addLine(latte({ productVariantId: "y", unitBasePrice: 0.2, modifiers: [], quantity: 1 }));
  assert.equal(s().subtotal(), 130.38);
});

test("U10 lineUnitPrice suma base + modificadores + extras", () => {
  assert.equal(
    lineUnitPrice({ unitBasePrice: 40, modifiers: [{ modifierOptionId: "a", name: "a", priceDelta: 5 }], extraIngredients: [{ ingredientId: "i", name: "i", quantity: 1, unit: "PUMP", priceDelta: 3 }] }),
    48
  );
});

test("U11 cartLineToSaleItemInput no manda notas vacías", () => {
  s().addLine(latte());
  const input = cartLineToSaleItemInput(s().lines[0]);
  assert.equal(input.notes, undefined);
  assert.deepEqual(input.modifierOptionIds, ["soya"]);
});

test("U12 incrementLine se detiene en MAX_LINE_QUANTITY (antes no tenía tope)", () => {
  s().addLine(latte());
  const id = s().lines[0].lineId;
  for (let i = 0; i < 999; i++) s().incrementLine(id);
  assert.equal(s().lines[0].quantity, MAX_LINE_QUANTITY);
});

test("U13 formatCurrency MXN", () => {
  assert.equal(formatCurrency(1234.5), "$1,234.50");
  assert.equal(formatCurrency("26"), "$26.00");
});

test("U14 formatCurrency con texto inválido muestra $NaN (hallazgo)", () => {
  assert.equal(formatCurrency("abc"), "$NaN");
});

test("U15 toWhatsAppNumber", () => {
  assert.equal(toWhatsAppNumber("341 123 4567"), "523411234567");
  assert.equal(toWhatsAppNumber("+52 1 341 123 4567"), "5213411234567");
  assert.equal(toWhatsAppNumber("12345"), null);
});

test("U16 isValidEmail", () => {
  assert.ok(isValidEmail("ana@nomada.cafe"));
  assert.ok(!isValidEmail("no-es-email"));
  assert.ok(!isValidEmail("a b@c.d"));
});

test("U17 pluralize y unitStep", () => {
  assert.equal(pluralize(1, "producto"), "1 producto");
  assert.equal(pluralize(0, "producto"), "0 productos");
  assert.equal(unitStep("PIEZA"), "1");
  assert.equal(unitStep("ML"), "0.01");
  assert.equal(unitStep(null), "0.01");
});

test("U18 randomId produce UUID v4 único", () => {
  const ids = new Set(Array.from({ length: 1000 }, randomId));
  assert.equal(ids.size, 1000);
  for (const id of ids) assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

test("U-C1 el subtotal se redondea a centavos (sin errores de punto flotante)", () => {
  // 43 + 2.88 = 45.88; 45.88 * 3 = 137.64 exacto en centavos.
  s().addLine(latte({ quantity: 3 }));
  s().addLine(latte({ productVariantId: "x", unitBasePrice: 0.1, modifiers: [], quantity: 3 }));
  assert.equal(s().subtotal(), 137.94);
  assert.equal(Number.isInteger(Math.round(s().subtotal() * 100)), true);
  assert.equal(String(s().subtotal()), "137.94");
});

test("U-C2 una línea no pasa de MAX_LINE_QUANTITY", () => {
  s().addLine(latte({ quantity: MAX_LINE_QUANTITY - 1 }));
  const id = s().lines[0].lineId;
  s().incrementLine(id);
  s().incrementLine(id);
  assert.equal(s().lines[0].quantity, MAX_LINE_QUANTITY);
  s().addLine(latte({ quantity: 5 }));
  assert.equal(s().lines[0].quantity, MAX_LINE_QUANTITY);
  s().addLine(latte({ productVariantId: "otro", quantity: 500 }));
  assert.equal(s().lines[1].quantity, MAX_LINE_QUANTITY);
});

test("updateLine cambia la misma línea: conserva id, lugar y cantidad", () => {
  s().addLine(latte({ quantity: 3 }));
  s().addLine(latte({ productVariantId: "bagel", productName: "Bagel", modifiers: [] }));
  const id = s().lines[0].lineId;
  const extra = { ingredientId: "shot", name: "Shot", quantity: 1, unit: "PIEZA", priceDelta: 12 };
  s().updateLine(id, latte({ productVariantId: "latte-grande", variantName: "Grande", unitBasePrice: 55, extraIngredients: [extra], notes: "tibio" }));
  assert.equal(s().lines.length, 2);
  const [line] = s().lines;
  assert.equal(line.lineId, id);
  assert.equal(line.quantity, 3);
  assert.equal(line.variantName, "Grande");
  assert.equal(line.notes, "tibio");
  assert.deepEqual(line.extraIngredients, [extra]);
});

test("updateLine junta la línea si queda idéntica a otra, sin perder piezas", () => {
  s().addLine(latte({ quantity: 2 }));
  s().addLine(latte({ notes: "tibio" }));
  const second = s().lines[1].lineId;
  s().updateLine(second, latte({ quantity: 1 }));
  assert.equal(s().lines.length, 1);
  assert.equal(s().lines[0].lineId, second);
  assert.equal(s().lines[0].quantity, 3);
});

test("updateLine no junta si rebasa el tope de la línea", () => {
  s().addLine(latte({ quantity: MAX_LINE_QUANTITY }));
  s().addLine(latte({ notes: "tibio" }));
  s().updateLine(s().lines[1].lineId, latte({ quantity: 1 }));
  assert.deepEqual(s().lines.map((l) => l.quantity), [MAX_LINE_QUANTITY, 1]);
});

test("updateLine respeta existencias y no revive una línea quitada", () => {
  s().addLine(latte());
  const id = s().lines[0].lineId;
  s().updateLine(id, latte({ productVariantId: "sudadera-m", modifiers: [], quantity: 5, maxQuantity: 2 }));
  assert.equal(s().lines[0].quantity, 2);
  s().removeLine(id);
  s().updateLine(id, latte());
  assert.equal(s().lines.length, 0);
});
