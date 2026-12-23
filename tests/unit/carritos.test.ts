import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cartItemsPhrase,
  cartReminderMessage,
  cleanCartLines,
  summarizeCartResults,
  withinCartHours,
} from "../../lib/saved-carts-shared";

test("carritos: limpia líneas (suma repetidas, topes, ids inválidos)", () => {
  assert.deepEqual(
    cleanCartLines([
      { variantId: "a", quantity: 2 },
      { variantId: "a", quantity: 60 },
      { variantId: "b", quantity: 0 },
      { variantId: "<x>", quantity: 1 },
      { variantId: "c", quantity: "3" },
    ]),
    [
      { variantId: "a", quantity: 50 },
      { variantId: "c", quantity: 3 },
    ]
  );
  assert.deepEqual(cleanCartLines("x"), []);
});

test("carritos: frase de productos, mensaje y horario", () => {
  assert.equal(cartItemsPhrase(["Croquetas"]), "Croquetas");
  assert.equal(cartItemsPhrase(["Croquetas", "Collar"]), "Croquetas y Collar");
  assert.equal(cartItemsPhrase(["Croquetas", "Collar", "Arena"]), "Croquetas y 2 productos más");
  assert.equal(
    cartReminderMessage({ name: "Ana López", items: "Croquetas", siteName: "Pata de Perro", url: "https://x.mx/c" }),
    "Hola Ana, dejaste Croquetas en tu carrito de Pata de Perro. Te lo guardamos: termina tu pedido aquí https://x.mx/c"
  );
  assert.equal(withinCartHours(8), false);
  assert.equal(withinCartHours(12), true);
  assert.equal(withinCartHours(20), false);
});

test("carritos: resultados por teléfono dentro de la ventana", () => {
  const day = 24 * 60 * 60 * 1000;
  const t0 = new Date("2026-12-01T12:00:00Z");
  const at = (d: number) => new Date(t0.getTime() + d * day);
  const carts = [
    { phone: "1", remindedAt: t0 },
    { phone: "2", remindedAt: t0 },
    { phone: "3", remindedAt: t0 },
  ];
  const orders = [
    { id: "o1", phone: "1", at: at(1), total: 300 },
    { id: "o2", phone: "1", at: at(2), total: 100 },
    { id: "o3", phone: "2", at: at(8), total: 999 }, // fuera de la ventana
    { id: "o4", phone: "3", at: at(-1), total: 999 }, // antes del recordatorio
  ];
  assert.deepEqual(summarizeCartResults(carts, orders, 7), { reminded: 3, recovered: 1, rate: 33, revenue: 400 });
  assert.deepEqual(summarizeCartResults([], []), { reminded: 0, recovered: 0, rate: 0, revenue: 0 });
});
