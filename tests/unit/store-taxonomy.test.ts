import { test } from "node:test";
import assert from "node:assert/strict";
import { compareSizes, isSecondHand, normalizeSize, sizesLabel } from "../../lib/store-taxonomy";

test("segunda mano por la categoría, su padre o el producto", () => {
  assert.equal(isSecondHand("Ropa de segunda mano"), true);
  assert.equal(isSecondHand("Ropa", null, "Chamarra seminueva"), true);
  assert.equal(isSecondHand("Juguetes", "Accesorios", "Pelota"), false);
});

test("talla del campo Talla: letras, palabras y números", () => {
  assert.equal(normalizeSize("m"), "M");
  assert.equal(normalizeSize("Talla L"), "L");
  assert.equal(normalizeSize("Mediana"), "M");
  assert.equal(normalizeSize("extra  grande"), "XL");
  assert.equal(normalizeSize("Talla 03"), "3");
  assert.equal(normalizeSize("8"), "8");
  assert.equal(normalizeSize("Única"), "Única");
  assert.equal(normalizeSize("  "), null);
  assert.equal(normalizeSize(null), null);
});

test("tallas en orden: números, luego letras, luego lo demás", () => {
  assert.deepEqual(["L", "12", "XS", "Única", "2", "M"].sort(compareSizes), ["2", "12", "XS", "M", "L", "Única"]);
  assert.equal(sizesLabel(["M"]), "Talla M");
  assert.equal(sizesLabel(["L", "S", "M"]), "Tallas S–L");
  assert.equal(sizesLabel([]), null);
});
