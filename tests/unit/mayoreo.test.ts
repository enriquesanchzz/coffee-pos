import { test } from "node:test";
import assert from "node:assert/strict";
import { parseWholesale, wholesaleLabel, wholesaleUnitPrice } from "../../lib/wholesale-shared";

const base = { listPrice: 100, wholesalePrice: 80, minQty: 5, quantity: 1, isWholesaleCustomer: false };

test("por cantidad: desde la mínima", () => {
  assert.equal(wholesaleUnitPrice({ ...base, quantity: 4 }), null);
  assert.equal(wholesaleUnitPrice({ ...base, quantity: 5 }), 80);
  assert.equal(wholesaleUnitPrice({ ...base, quantity: 12 }), 80);
});

test("mayorista: siempre, aunque lleve una", () => {
  assert.equal(wholesaleUnitPrice({ ...base, isWholesaleCustomer: true }), 80);
  assert.equal(wholesaleUnitPrice({ ...base, minQty: null, isWholesaleCustomer: true }), 80);
});

test("sin mínima: solo mayoristas", () => {
  assert.equal(wholesaleUnitPrice({ ...base, minQty: null, quantity: 50 }), null);
});

test("sin precio o si no es más barato, no aplica", () => {
  assert.equal(wholesaleUnitPrice({ ...base, wholesalePrice: null, isWholesaleCustomer: true }), null);
  assert.equal(wholesaleUnitPrice({ ...base, wholesalePrice: 100, quantity: 10 }), null);
  assert.equal(wholesaleUnitPrice({ ...base, listPrice: 70, quantity: 10 }), null); // el precio normal bajó
});

test("captura del producto", () => {
  assert.deepEqual(parseWholesale({ wholesalePrice: "80.5", wholesaleMinQty: "6" }, 100), { wholesalePrice: 80.5, wholesaleMinQty: 6 });
  assert.deepEqual(parseWholesale({ wholesalePrice: " 75 ", wholesaleMinQty: "" }, 100), { wholesalePrice: 75, wholesaleMinQty: null });
  assert.deepEqual(parseWholesale({ wholesalePrice: "", wholesaleMinQty: "" }, 100), { wholesalePrice: null, wholesaleMinQty: null });
  assert.throws(() => parseWholesale({ wholesalePrice: "", wholesaleMinQty: "5" }, 100), /Pon el precio de mayoreo/);
  assert.throws(() => parseWholesale({ wholesalePrice: "100", wholesaleMinQty: "" }, 100), /menor al precio normal/);
  assert.throws(() => parseWholesale({ wholesalePrice: "0", wholesaleMinQty: "" }, 100), /mayor a cero/);
  assert.throws(() => parseWholesale({ wholesalePrice: "80.555", wholesaleMinQty: "" }, 100), /dos decimales/);
  assert.throws(() => parseWholesale({ wholesalePrice: "80", wholesaleMinQty: "1" }, 100), /de 2 a 999/);
  assert.throws(() => parseWholesale({ wholesalePrice: "80", wholesaleMinQty: "2.5" }, 100), /de 2 a 999/);
});

test("etiqueta", () => {
  const f = (n: number) => `$${n.toFixed(2)}`;
  assert.equal(wholesaleLabel(80, 5, f), "Mayoreo $80.00 desde 5 pzas");
  assert.equal(wholesaleLabel(80, null, f), "Mayoreo $80.00 (solo mayoristas)");
  assert.equal(wholesaleLabel(null, 5, f), null);
});
