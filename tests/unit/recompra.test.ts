import { test } from "node:test";
import assert from "node:assert/strict";
import { personalCadence, resolveReminderDays } from "../../lib/reminder-cadence";
import { summarizeReminderResults } from "../../lib/reminder-results-shared";

test("ritmo personal: mediana de los intervalos entre resurtidos", () => {
  assert.equal(personalCadence(["2026-10-01"]), null);
  assert.deepEqual(personalCadence(["2026-10-01", "2026-10-29"]), { days: 28, restocks: 2 });
  // Un intervalo raro (vacaciones) no lo mueve: mediana de 20, 22 y 60.
  assert.deepEqual(personalCadence(["2026-06-01", "2026-06-21", "2026-07-13", "2026-09-11"]), { days: 22, restocks: 4 });
  // Desordenado y con días repetidos.
  assert.deepEqual(personalCadence(["2026-10-29", "2026-10-01", "2026-10-01"]), { days: 28, restocks: 2 });
});

test("compras a pocos días cuentan como un solo resurtido; límites de 7 y 180 días", () => {
  // Lunes y miércoles = mismo resurtido.
  assert.equal(personalCadence(["2026-10-05", "2026-10-07"]), null);
  assert.deepEqual(personalCadence(["2026-10-05", "2026-10-07", "2026-11-04"]), { days: 30, restocks: 2 });
  assert.deepEqual(personalCadence(["2026-10-01", "2026-10-05"]), { days: 7, restocks: 2 });
  assert.deepEqual(personalCadence(["2025-01-01", "2026-01-01"]), { days: 180, restocks: 2 });
});

test("qué días tocan: producto apagado, ritmo personal, producto, general", () => {
  const personal = { days: 21 };
  assert.equal(resolveReminderDays({ productDays: 0, generalDays: 30, personal, usePersonal: true }), null);
  assert.deepEqual(resolveReminderDays({ productDays: 14, generalDays: 30, personal, usePersonal: true }), { days: 21, basis: "personal" });
  assert.deepEqual(resolveReminderDays({ productDays: 14, generalDays: 30, personal, usePersonal: false }), { days: 14, basis: "producto" });
  assert.deepEqual(resolveReminderDays({ productDays: null, generalDays: 30, personal: null, usePersonal: true }), { days: 30, basis: "general" });
  assert.equal(resolveReminderDays({ productDays: null, generalDays: 0, personal: null, usePersonal: true }), null);
});

test("resultados: regresó si compró de esa área en los 14 días siguientes", () => {
  const d = (s: string) => new Date(s);
  const result = summarizeReminderResults(
    [
      // Pet Shop guarda un registro por producto: cuenta como un envío.
      { customerId: "ana", kind: "PET_SHOP_RESURTIDO", at: d("2026-11-01T15:00:00Z") },
      { customerId: "ana", kind: "PET_SHOP_RESURTIDO", at: d("2026-11-01T15:00:00Z") },
      { customerId: "luis", kind: "PET_SHOP_RESURTIDO", at: d("2026-11-02T15:00:00Z") },
      { customerId: "eva", kind: "CAFE_TE_EXTRANAMOS", at: d("2026-11-03T15:00:00Z") },
    ],
    [
      { id: "s1", customerId: "ana", at: d("2026-11-05T18:00:00Z"), total: 450, cafe: false, pet: true },
      { id: "s2", customerId: "ana", at: d("2026-11-10T18:00:00Z"), total: 50, cafe: false, pet: true },
      // Antes del recordatorio: no cuenta.
      { id: "s3", customerId: "luis", at: d("2026-11-01T18:00:00Z"), total: 300, cafe: false, pet: true },
      // Después de 14 días: no cuenta.
      { id: "s4", customerId: "luis", at: d("2026-11-20T18:00:00Z"), total: 300, cafe: false, pet: true },
      // Compró café, no Pet Shop.
      { id: "s5", customerId: "eva", at: d("2026-11-04T18:00:00Z"), total: 80, cafe: true, pet: false },
    ]
  );
  assert.deepEqual(result.PET_SHOP_RESURTIDO, { sent: 2, returned: 1, rate: 50, revenue: 500 });
  assert.deepEqual(result.CAFE_TE_EXTRANAMOS, { sent: 1, returned: 1, rate: 100, revenue: 80 });
});
