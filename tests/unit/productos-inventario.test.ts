import assert from "node:assert/strict";
import { test } from "node:test";
import { CAFE_PILL, categoryPills } from "@/lib/category-pills";
import { movementLabel } from "@/lib/inventory-movements";
import { productStock } from "@/lib/product-stock";
import { stockNeedLabel } from "@/lib/stock-status";

const cat = (id: string, businessUnit: "PET_SHOP" | "CAFE", parentId: string | null = null) => ({ id, name: id, parentId, businessUnit });
const CATEGORIES = [
  cat("Accesorios", "PET_SHOP"),
  cat("Juguetes", "PET_SHOP"),
  cat("Peluches", "PET_SHOP", "Juguetes"),
  cat("Cuerdas", "PET_SHOP", "Juguetes"),
  cat("Perro", "PET_SHOP"),
  cat("Calientes", "CAFE"),
  cat("Espresso", "CAFE", "Calientes"),
];
const COUNTS = new Map([["Peluches", 2], ["Perro", 1], ["Espresso", 3]]);
const names = (row: { pills: { name: string }[] }) => row.pills.map((p) => p.name);

test("categorías: abre en todas, las vacías al final y Cafetería como una más", () => {
  const { rows, ids, unit } = categoryPills(CATEGORIES, COUNTS, "");
  assert.equal(ids, null);
  assert.equal(unit, "PET_SHOP");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].active, null);
  // Juguetes no tiene productos propios, pero sí en una subcategoría.
  assert.deepEqual(names(rows[0]), ["Juguetes", "Perro", "Cafetería", "Accesorios"]);
});

test("categorías: las subcategorías salen al elegir la suya", () => {
  const top = categoryPills(CATEGORIES, COUNTS, "Juguetes");
  assert.deepEqual(names(top.rows[1]), ["Peluches", "Cuerdas"]);
  assert.deepEqual([...top.ids!].sort(), ["Cuerdas", "Juguetes", "Peluches"]);
  const sub = categoryPills(CATEGORIES, COUNTS, "Peluches");
  assert.equal(sub.rows[0].active, "Juguetes");
  assert.equal(sub.rows[1].active, "Peluches");
  assert.deepEqual([...sub.ids!], ["Peluches"]);
});

test("categorías: Cafetería abre las suyas", () => {
  const cafe = categoryPills(CATEGORIES, COUNTS, CAFE_PILL);
  assert.equal(cafe.unit, "CAFE");
  assert.deepEqual(names(cafe.rows[1]), ["Calientes"]);
  assert.deepEqual([...cafe.ids!].sort(), ["Calientes", "Espresso"]);
  const sub = categoryPills(CATEGORIES, COUNTS, "Espresso");
  assert.deepEqual(sub.rows.map((r) => r.active), [CAFE_PILL, "Calientes", "Espresso"]);
});

test("una categoría que ya no existe muestra todas", () => {
  assert.equal(categoryPills(CATEGORIES, COUNTS, "borrada").ids, null);
});

test("existencias de un producto en su tarjeta", () => {
  const v = (onHand: number | null, extra = {}) => ({ isActive: true, stock: onHand === null ? null : { onHand }, kitStock: null, ...extra });
  assert.equal(productStock({ type: "RECETA", variants: [v(null)] }), "receta");
  // Un negativo no resta a las demás variantes; las inactivas no cuentan.
  assert.equal(productStock({ type: "REVENTA_DIRECTA", variants: [v(3), v(-2), v(9, { isActive: false })] }), 3);
  assert.equal(productStock({ type: "REVENTA_DIRECTA", variants: [v(0)] }), 0);
  assert.equal(productStock({ type: "REVENTA_DIRECTA", variants: [v(null, { kitStock: 2 })] }), 2);
  assert.equal(productStock({ type: "REVENTA_DIRECTA", variants: [v(null)] }), null);
});

test("nombre de cada movimiento, sin enseñar ids", () => {
  assert.deepEqual(movementLabel("VENTA", "Venta abc"), { label: "Venta", detail: null });
  assert.equal(movementLabel("VENTA", "Anulación venta abc").label, "Venta anulada");
  assert.equal(movementLabel("VENTA", "Devolución venta abc").label, "Devolución");
  assert.deepEqual(movementLabel("COMPRA", "Recepción orden abc"), { label: "Entrada", detail: null });
  assert.deepEqual(movementLabel("AJUSTE_MANUAL", " conteo físico "), { label: "Ajuste", detail: "conteo físico" });
});

test("cuánto hace falta pedir", () => {
  assert.equal(stockNeedLabel(-101, "ml"), "Faltan 101 ml");
  assert.equal(stockNeedLabel(0, "pza"), "Sin existencias");
  assert.equal(stockNeedLabel(3, "pza"), "Quedan 3 pza");
});
