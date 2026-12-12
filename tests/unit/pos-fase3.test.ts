import { test } from "node:test";
import assert from "node:assert/strict";
import { countedCashTotal, isLongShift, suggestedCashAmounts } from "../../lib/cash-count";
import { newOrdersLabel, newOrdersSince, newOrdersToast, titleWithCount, ONLINE_ORDERS_POLL_MS } from "../../lib/online-orders-alert";

test("Paga con: el siguiente billete redondo arriba del total", () => {
  assert.deepEqual(suggestedCashAmounts(98), [100, 200, 500]);
  assert.deepEqual(suggestedCashAmounts(149), [150, 200, 500]);
  assert.deepEqual(suggestedCashAmounts(37.5), [50, 100, 200]);
  assert.deepEqual(suggestedCashAmounts(780), [800, 1000]);
  // Igual al total no se sugiere (para eso está "Exacto").
  assert.deepEqual(suggestedCashAmounts(100), [200, 500, 1000]);
  assert.deepEqual(suggestedCashAmounts(0), []);
  assert.deepEqual(suggestedCashAmounts(-5), []);
});

test("conteo por billetes y monedas", () => {
  assert.equal(countedCashTotal({}), 0);
  assert.equal(countedCashTotal({ "500": "2", "200": "1", "20": "3", "0.5": "3" }), 1261.5);
  // Vacío, negativo o con decimales no suma de más.
  assert.equal(countedCashTotal({ "100": "", "50": "-2", "10": "2.7", "1": "abc" }), 20);
});

test("turno largo", () => {
  assert.equal(isLongShift(23, 24), false);
  assert.equal(isLongShift(24, 24), true);
  assert.equal(isLongShift(100, 0), false);
});

test("aviso de pedidos en línea", () => {
  assert.ok(ONLINE_ORDERS_POLL_MS < 30_000);
  // La primera consulta no avisa de los que ya estaban.
  assert.equal(newOrdersSince(null, 3), 0);
  assert.equal(newOrdersSince(1, 3), 2);
  assert.equal(newOrdersSince(3, 1), 0);
  assert.equal(newOrdersLabel(1), "1 nuevo");
  assert.equal(newOrdersLabel(4), "4 nuevos");
  assert.equal(newOrdersToast(1), "Llegó un pedido en línea.");
  assert.equal(newOrdersToast(2), "Llegaron 2 pedidos en línea.");
  assert.equal(titleWithCount("Caja", 2), "(2) Caja");
  assert.equal(titleWithCount("(2) Caja", 5), "(5) Caja");
  assert.equal(titleWithCount("(5) Caja", 0), "Caja");
});
