import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzePeakHours, slotLabel, weekdayOf, type PeakSale } from "../../lib/peak-hours-shared";

const sale = (dateKey: string, hour: number, employeeId: string, total = 100): PeakSale => ({
  dateKey,
  hour,
  total,
  employeeId,
  employeeName: employeeId === "a" ? "Ana" : "Beto",
});

test("weekdayOf empieza en lunes", () => {
  assert.equal(weekdayOf("2026-12-21"), 0); // lunes
  assert.equal(weekdayOf("2026-12-27"), 6); // domingo
  assert.equal(slotLabel(5, 13), "sábado de 13:00 a 14:00");
});

test("mapa de calor: ventas contadas, nivel y hora pico", () => {
  // 2 semanas (14 días). Sábados 13h: 6 ventas por sábado, una sola cajera.
  const sales: PeakSale[] = [];
  for (const day of ["2026-12-12", "2026-12-19"]) for (let i = 0; i < 6; i++) sales.push(sale(day, 13, "a"));
  // Lunes 9h: 1 venta por lunes, dos cajeros un día.
  sales.push(sale("2026-12-14", 9, "a"), sale("2026-12-14", 9, "b"), sale("2026-12-21", 9, "b"));
  const r = analyzePeakHours(sales, 14);

  assert.equal(r.totalSales, 15);
  assert.equal(r.salesPerWeek, 7.5);
  assert.equal(r.firstHour, 9);
  assert.equal(r.lastHour, 13);
  const sat13 = r.cells.find((c) => c.weekday === 5 && c.hour === 13)!;
  assert.deepEqual([sat13.sales, sat13.revenue, sat13.cashiers, sat13.level], [12, 1200, 1, 4]);
  const mon9 = r.cells.find((c) => c.weekday === 0 && c.hour === 9)!;
  assert.deepEqual([mon9.sales, mon9.cashiers, mon9.level], [3, 1.5, 1]);
  assert.equal(r.cells.find((c) => c.weekday === 2 && c.hour === 11)!.level, 0);

  assert.deepEqual(r.peaks.map((p) => [p.weekday, p.hour]), [
    [5, 13],
    [0, 9],
  ]);
  // Sábado 13h es fuerte y la atiende una sola persona: reforzar.
  assert.deepEqual(r.reinforce.map((c) => [c.weekday, c.hour]), [[5, 13]]);
  assert.equal(r.bestDay?.weekday, 5);
  assert.equal(r.bestHour?.hour, 13);
});

test("con 13 semanas gana el día con más ventas aunque el promedio se redondee igual", () => {
  // 6/13 y 7/13 se redondeaban a 0.5: ganaba el lunes.
  const sales = [...Array(6)].map(() => sale("2026-12-21", 9, "a")).concat([...Array(7)].map(() => sale("2026-12-25", 11, "a")));
  const r = analyzePeakHours(sales, 91);
  assert.deepEqual([r.bestDay?.weekday, r.bestDay?.sales], [4, 7]);
  assert.deepEqual([r.bestHour?.hour, r.bestHour?.sales], [11, 7]);
});

test("por cajero: ventas, ticket, horas activas y parte en horas pico", () => {
  const sales = [
    sale("2026-12-19", 13, "a", 200),
    sale("2026-12-19", 13, "a", 100),
    sale("2026-12-19", 14, "a", 300),
    sale("2026-12-21", 9, "b", 50),
  ];
  const r = analyzePeakHours(sales, 7);
  const ana = r.cashiers.find((c) => c.name === "Ana")!;
  assert.deepEqual(
    [ana.sales, ana.revenue, ana.averageTicket, ana.activeHours, ana.salesPerHour, ana.topHours],
    [3, 600, 200, 2, 1.5, [13, 14]]
  );
  assert.equal(r.cashiers[0].name, "Ana");
  assert.ok(ana.peakShare > 0);
});

test("sin ventas", () => {
  const r = analyzePeakHours([], 28);
  assert.equal(r.totalSales, 0);
  assert.equal(r.bestDay, null);
  assert.equal(r.peaks.length, 0);
  assert.ok(r.cells.every((c) => c.level === 0));
});
