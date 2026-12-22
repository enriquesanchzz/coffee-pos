import { test } from "node:test";
import assert from "node:assert/strict";
import {
  isDateKey,
  monthRange,
  netProfit,
  parseMonthKey,
  sameDayInMonth,
  shiftMonth,
} from "../../lib/expense-shared";

test("parseMonthKey acepta YYYY-MM y rechaza lo demás", () => {
  assert.deepEqual(parseMonthKey("2026-12"), { year: 2026, month: 12 });
  assert.equal(parseMonthKey("2026-13"), null);
  assert.equal(parseMonthKey("2026-1"), null);
  assert.equal(parseMonthKey(undefined), null);
  assert.equal(parseMonthKey("diciembre"), null);
});

test("shiftMonth cruza años", () => {
  assert.equal(shiftMonth("2026-12", 1), "2027-01");
  assert.equal(shiftMonth("2027-01", -1), "2026-12");
  assert.equal(shiftMonth("2026-06", -6), "2025-12");
});

test("monthRange da el primer y último día, con febrero bisiesto", () => {
  assert.deepEqual(monthRange("2026-12"), { from: "2026-12-01", to: "2026-12-31" });
  assert.deepEqual(monthRange("2028-02"), { from: "2028-02-01", to: "2028-02-29" });
  assert.deepEqual(monthRange("2027-02"), { from: "2027-02-01", to: "2027-02-28" });
});

test("sameDayInMonth recorta al último día si el día no existe", () => {
  assert.equal(sameDayInMonth("2026-01-31", "2026-02"), "2026-02-28");
  assert.equal(sameDayInMonth("2026-11-05", "2026-12"), "2026-12-05");
  assert.equal(sameDayInMonth("2026-12-31", "2027-04"), "2027-04-30");
});

test("isDateKey rechaza fechas que no existen", () => {
  assert.equal(isDateKey("2026-12-22"), true);
  assert.equal(isDateKey("2026-02-30"), false);
  assert.equal(isDateKey("22/12/2026"), false);
  assert.equal(isDateKey(20261222), false);
});

test("netProfit resta los gastos al margen", () => {
  assert.deepEqual(netProfit({ revenue: 1000, cogs: 400, expenses: 250 }), {
    grossProfit: 600,
    netProfit: 350,
    netMarginPct: 35,
  });
  const loss = netProfit({ revenue: 100, cogs: 40, expenses: 90.5 });
  assert.equal(loss.netProfit, -30.5);
  assert.equal(netProfit({ revenue: 0, cogs: 0, expenses: 10 }).netMarginPct, 0);
});
