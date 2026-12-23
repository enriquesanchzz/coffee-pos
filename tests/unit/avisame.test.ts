import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cleanStockAlertInput,
  stockAlertMessage,
  summarizeStockAlertResults,
  withinStockAlertHours,
} from "../../lib/stock-alerts-shared";

test("avísame: valida nombre, opción y permiso; detecta el campo trampa", () => {
  assert.deepEqual(cleanStockAlertInput({ variantId: " v1 ", name: "  Ana   López ", consent: true }), {
    variantId: "v1",
    name: "Ana López",
    consent: true,
    honeypot: false,
  });
  assert.throws(() => cleanStockAlertInput({ variantId: "v1", name: "A", consent: true }), /nombre/);
  assert.throws(() => cleanStockAlertInput({ variantId: "", name: "Ana", consent: true }), /opción/);
  assert.throws(() => cleanStockAlertInput({ variantId: "v1", name: "Ana", consent: "true" }), /Acepta/);
  assert.equal(cleanStockAlertInput({ variantId: "v1", name: "Ana", consent: true, website: "x" }).honeypot, true);
});

test("avísame: mensaje y horario", () => {
  assert.equal(
    stockAlertMessage({ name: "Ana López", label: "Croquetas · 4 kg", siteName: "Pata de Perro", url: "https://x.mx/p" }),
    "Hola Ana, ya tenemos Croquetas · 4 kg en Pata de Perro, como nos pediste que te avisáramos. Puedes pedirlo aquí: https://x.mx/p"
  );
  assert.match(stockAlertMessage({ name: "Ana", label: "X", siteName: "S", url: null }), /nuestra tienda en línea\.$/);
  assert.equal(withinStockAlertHours(8), false);
  assert.equal(withinStockAlertHours(9), true);
  assert.equal(withinStockAlertHours(19), true);
  assert.equal(withinStockAlertHours(20), false);
});

test("avísame: resultados por teléfono o cliente, dentro de la ventana", () => {
  const day = 24 * 60 * 60 * 1000;
  const t0 = new Date("2026-12-01T12:00:00Z");
  const at = (d: number) => new Date(t0.getTime() + d * day);
  const alerts = [
    { variantId: "v1", phone: "3410000001", customerId: null, notifiedAt: t0 },
    { variantId: "v1", phone: "3410000002", customerId: "c2", notifiedAt: t0 },
    { variantId: "v2", phone: "3410000003", customerId: null, notifiedAt: t0 },
  ];
  const purchases = [
    // En línea, mismo teléfono, a los 2 días.
    { key: "o1", variantId: "v1", phone: "3410000001", customerId: null, at: at(2), amount: 300 },
    // En caja, mismo cliente, a los 10 días.
    { key: "s1", variantId: "v1", phone: null, customerId: "c2", at: at(10), amount: 150 },
    // Otra opción: no cuenta.
    { key: "o2", variantId: "v1", phone: "3410000003", customerId: null, at: at(1), amount: 99 },
    // Fuera de la ventana: no cuenta.
    { key: "o3", variantId: "v2", phone: "3410000003", customerId: null, at: at(20), amount: 99 },
    // Antes del aviso: no cuenta.
    { key: "o4", variantId: "v1", phone: "3410000001", customerId: null, at: at(-1), amount: 50 },
  ];
  assert.deepEqual(summarizeStockAlertResults(alerts, purchases, 14), { notified: 3, bought: 2, rate: 67, revenue: 450 });
  assert.deepEqual(summarizeStockAlertResults([], []), { notified: 0, bought: 0, rate: 0, revenue: 0 });
});
