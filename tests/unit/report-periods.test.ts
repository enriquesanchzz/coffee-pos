import { test } from "node:test";
import assert from "node:assert/strict";
import { reportPeriods } from "../../lib/report-periods";

const at = (today: string, from: string, to: string, explicit = true) => {
  const r = reportPeriods({ view: "utilidad", today, from, to, explicit });
  return { ...r, active: r.periods.filter((p) => p.active).map((p) => p.key) };
};

test("sin fechas en la dirección: 30 días", () => {
  const r = at("2027-01-01", "2026-12-02", "2027-01-01", false);
  assert.deepEqual([r.active, r.custom], [["30"], false]);
  assert.equal(r.periods[0].href, "/reportes?view=utilidad");
});

test("mes pasado cruza el año y este mes llega hasta hoy", () => {
  const r = at("2027-01-01", "2026-12-01", "2026-12-31");
  assert.deepEqual([r.active, r.custom], [["mes-pasado"], false]);
  assert.equal(r.periods[1].href, "/reportes?view=utilidad&from=2027-01-01&to=2027-01-01");
  assert.equal(r.periods[2].href, "/reportes?view=utilidad&from=2026-12-01&to=2026-12-31");
});

test("nunca hay dos periodos elegidos, aunque las fechas coincidan", () => {
  // El 31, "30 días" y "Este mes" empiezan el mismo día.
  assert.deepEqual(at("2026-12-31", "2026-12-01", "2026-12-31", false).active, ["30"]);
  assert.deepEqual(at("2026-12-31", "2026-12-01", "2026-12-31").active, ["mes"]);
});

test("otras fechas: elegidas a mano", () => {
  const r = at("2027-01-15", "2026-11-03", "2026-11-09");
  assert.deepEqual([r.active, r.custom], [[], true]);
});
