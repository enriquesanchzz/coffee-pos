import { test } from "node:test";
import assert from "node:assert/strict";
import { classifySection, isOnSale, isSecondHand, parseSize, sizesLabel, STORE_SECTIONS } from "../../lib/store-taxonomy";

test("8 secciones (con Todo), de una sola palabra y en orden", () => {
  assert.deepEqual(
    ["Todo", ...STORE_SECTIONS.map((s) => s.label)],
    ["Todo", "Ropa", "Juguetes", "Camas", "Paseo", "Bienestar", "Limpieza", "Ofertas"]
  );
  for (const s of STORE_SECTIONS) assert.doesNotMatch(s.label, /\s/);
});

test("la categoría del sistema decide la sección", () => {
  const c = (category: string, name = "Producto", parentCategory: string | null = null) =>
    classifySection({ category, parentCategory, name });
  assert.equal(c("Ropa"), "ropa");
  assert.equal(c("Ropa de segunda mano"), "ropa");
  assert.equal(c("Suéteres y sudaderas"), "ropa");
  assert.equal(c("Juguetes"), "juguetes");
  assert.equal(c("Peluches"), "juguetes");
  assert.equal(c("Camas ortopédicas"), "camas");
  assert.equal(c("Tapetes de descanso"), "camas");
  assert.equal(c("Arneses y collares"), "paseo");
  assert.equal(c("Correas"), "paseo");
  assert.equal(c("Higiene bucal"), "bienestar");
  assert.equal(c("Premios relajantes"), "bienestar");
  assert.equal(c("Limpiadores"), "limpieza");
  assert.equal(c("Eliminadores de olores"), "limpieza");
  assert.equal(c("Cuidado de superficies"), "limpieza");
  assert.equal(c("Tapetes sanitarios"), "limpieza");
});

test("si la categoría no dice nada, cuentan la categoría padre y el producto", () => {
  assert.equal(classifySection({ category: "Pequeños", parentCategory: "Camas", name: "Nido" }), "camas");
  assert.equal(classifySection({ category: "Accesorios", name: "Arnés acolchado" }), "paseo");
  assert.equal(classifySection({ category: "Segunda mano", name: "Camisa a cuadros" }), "ropa");
  assert.equal(classifySection({ category: "Accesorios", name: "Dispensador de bolsas" }), "paseo");
  assert.equal(classifySection({ category: "Accesorios", name: "Dispensador de premios" }), "juguetes");
  // "cama" no se confunde con "camisa".
  assert.equal(classifySection({ category: "Varios", name: "Camisa" }), "ropa");
  assert.equal(classifySection({ category: "Alimento", name: "Croquetas" }), null);
});

test("ofertas y segunda mano", () => {
  assert.equal(isOnSale("Liquidación"), true);
  assert.equal(isOnSale("Ropa", "Últimas piezas"), true);
  assert.equal(isOnSale("Promociones"), true);
  assert.equal(isOnSale("Juguetes", "Pelota"), false);
  assert.equal(isSecondHand("Ropa de segunda mano"), true);
  assert.equal(isSecondHand("Ropa", null, "Chamarra seminueva"), true);
  assert.equal(isSecondHand("Juguetes"), false);
});

test("talla de la presentación", () => {
  assert.equal(parseSize(null, "M"), "M");
  assert.equal(parseSize("xl", "Única"), "XL");
  assert.equal(parseSize(null, "Talla S / Azul"), "S");
  assert.equal(parseSize(null, "Extra grande"), "XL");
  assert.equal(parseSize(null, "Mediana"), "M");
  assert.equal(parseSize(null, "Chica"), "S");
  assert.equal(parseSize(null, "Única"), null);
  assert.equal(parseSize(null, "500 ml"), null);
  assert.equal(sizesLabel(["L", "S"]), "Tallas S–L");
  assert.equal(sizesLabel(["M"]), "Talla M");
  assert.equal(sizesLabel([]), null);
});
