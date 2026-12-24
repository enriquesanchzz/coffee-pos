import { test } from "node:test";
import assert from "node:assert/strict";
import {
  changePercent,
  currentOrNext,
  formatSeasonRange,
  isValidMonthDay,
  parseSeasonInput,
  previousOccurrence,
  seasonStatus,
  statusPhrase,
} from "../../lib/seasons-shared";

const navidad = { startMonth: 12, startDay: 1, endMonth: 12, endDay: 31, leadDays: 30 };
const reyes = { startMonth: 12, startDay: 26, endMonth: 1, endDay: 6, leadDays: 21 };
const perro = { startMonth: 8, startDay: 20, endMonth: 8, endDay: 26, leadDays: 21 };

test("currentOrNext: en curso, próxima y cruzando el año", () => {
  assert.deepEqual(currentOrNext(navidad, "2026-12-24"), { startKey: "2026-12-01", endKey: "2026-12-31" });
  assert.deepEqual(currentOrNext(navidad, "2027-01-02"), { startKey: "2027-12-01", endKey: "2027-12-31" });
  assert.deepEqual(currentOrNext(reyes, "2027-01-03"), { startKey: "2026-12-26", endKey: "2027-01-06" });
  assert.deepEqual(currentOrNext(reyes, "2027-01-07"), { startKey: "2027-12-26", endKey: "2028-01-06" });
  assert.deepEqual(previousOccurrence({ startKey: "2026-12-26" }, reyes), { startKey: "2025-12-26", endKey: "2026-01-06" });
});

test("seasonStatus y su frase", () => {
  const curso = seasonStatus(navidad, "2026-12-24");
  assert.equal(curso.status, "EN_CURSO");
  assert.equal(statusPhrase(curso), "En curso · quedan 8 días");
  assert.equal(statusPhrase(seasonStatus(navidad, "2026-12-31")), "En curso · último día");
  const proxima = seasonStatus(perro, "2026-08-01");
  assert.equal(proxima.status, "PROXIMA");
  assert.equal(statusPhrase(proxima), "Empieza en 19 días");
  assert.equal(statusPhrase(seasonStatus(perro, "2026-08-19")), "Empieza mañana");
  assert.equal(seasonStatus(perro, "2026-06-01").status, "MAS_ADELANTE");
});

test("formatSeasonRange", () => {
  assert.equal(formatSeasonRange(navidad), "1 – 31 dic");
  assert.equal(formatSeasonRange(reyes), "26 dic – 6 ene");
  assert.equal(formatSeasonRange({ startMonth: 2, startDay: 14, endMonth: 2, endDay: 14 }), "14 feb");
  assert.equal(formatSeasonRange({ startMonth: 10, startDay: 20, endMonth: 11, endDay: 2 }), "20 oct – 2 nov");
});

test("parseSeasonInput valida fechas, aviso y duración", () => {
  const ok = parseSeasonInput({ name: "  Día  del Perro ", startMonth: 8, startDay: 20, endMonth: 8, endDay: 26, leadDays: 21, notes: "" });
  assert.equal(ok.name, "Día del Perro");
  assert.equal(isValidMonthDay(2, 29), false);
  assert.throws(() => parseSeasonInput({ ...ok, startDay: 31, startMonth: 4 }), /fecha de inicio/);
  assert.throws(() => parseSeasonInput({ ...ok, leadDays: 120 }), /de 0 a 90/);
  assert.throws(() => parseSeasonInput({ ...ok, startMonth: 1, startDay: 1, endMonth: 6, endDay: 1 }), /hasta 3 meses/);
  assert.doesNotThrow(() => parseSeasonInput({ ...ok, startMonth: 12, startDay: 20, endMonth: 1, endDay: 6 }));
  assert.throws(() => parseSeasonInput({ ...ok, name: "ab" }), /3 a 60/);
});

test("changePercent", () => {
  assert.equal(changePercent(120, 100), 20);
  assert.equal(changePercent(50, 0), null);
});
