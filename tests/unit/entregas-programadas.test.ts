import { test } from "node:test";
import assert from "node:assert/strict";
import {
  availableDeliveryDates,
  cleanFailReason,
  deliveryDaysPhrase,
  formatDeliveryDate,
  isDateKey,
  normalizeDeliveryDays,
  shortDeliveryDate,
  weekdayOfKey,
} from "../../lib/delivery-schedule-shared";

// 2026-12-24 es jueves.
const TODAY = "2026-12-24";

test("días de reparto y frase", () => {
  assert.equal(weekdayOfKey(TODAY), 4);
  assert.deepEqual(normalizeDeliveryDays([5, "1", 1, 9, -1, 3.5, 0]), [0, 1, 5]);
  assert.equal(deliveryDaysPhrase([]), null);
  assert.equal(deliveryDaysPhrase([1, 3, 5]), "Lunes, miércoles y viernes");
  assert.equal(deliveryDaysPhrase([0, 6]), "Sábado y domingo");
  assert.equal(deliveryDaysPhrase([4]), "Jueves");
  assert.equal(deliveryDaysPhrase([1, 2, 3, 4, 5]), "De lunes a viernes");
  assert.equal(deliveryDaysPhrase([0, 1, 2, 3, 4, 5, 6]), "Todos los días");
});

test("fechas disponibles: hoy solo antes de la hora límite", () => {
  const before = availableDeliveryDates({ days: [1, 4], cutoff: "12:00", todayKey: TODAY, nowMinutes: 11 * 60 + 59 });
  assert.deepEqual(before.slice(0, 3), ["2026-12-24", "2026-12-28", "2026-12-31"]);
  const after = availableDeliveryDates({ days: [1, 4], cutoff: "12:00", todayKey: TODAY, nowMinutes: 12 * 60 });
  assert.deepEqual(after.slice(0, 2), ["2026-12-28", "2026-12-31"]);
  // Sin hora límite: siempre desde mañana.
  assert.equal(availableDeliveryDates({ days: [4], cutoff: null, todayKey: TODAY, nowMinutes: 0 })[0], "2026-12-31");
  // Sin días: zona sin fecha.
  assert.deepEqual(availableDeliveryDates({ days: [], cutoff: "12:00", todayKey: TODAY, nowMinutes: 0 }), []);
  // Tope de opciones y de días hacia adelante (cambia de año).
  const daily = availableDeliveryDates({ days: [0, 1, 2, 3, 4, 5, 6], cutoff: null, todayKey: TODAY, nowMinutes: 0 });
  assert.equal(daily.length, 6);
  assert.equal(daily.at(-1), "2026-12-30");
  assert.deepEqual(availableDeliveryDates({ days: [6], cutoff: null, todayKey: TODAY, nowMinutes: 0, horizon: 3 }), ["2026-12-26"]);
  assert.equal(availableDeliveryDates({ days: [5], cutoff: null, todayKey: "2026-12-30", nowMinutes: 0 })[0], "2027-01-01");
});

test("fechas en texto", () => {
  assert.equal(formatDeliveryDate("2026-12-28"), "lunes 28 de diciembre");
  assert.equal(formatDeliveryDate(TODAY, TODAY), "hoy, jueves 24 de diciembre");
  assert.equal(formatDeliveryDate("2026-12-25", TODAY), "mañana, viernes 25 de diciembre");
  assert.equal(shortDeliveryDate("2027-01-04"), "lun 4 ene");
  assert.equal(isDateKey("2026-12-28"), true);
  assert.equal(isDateKey("2026-13-40"), false);
  assert.equal(isDateKey("28/12/2026"), false);
});

test("motivo de no entrega", () => {
  assert.equal(cleanFailReason("  No  había nadie "), "No había nadie");
  assert.throws(() => cleanFailReason(" "), /motivo/);
  assert.throws(() => cleanFailReason("x".repeat(201)), /200/);
});
