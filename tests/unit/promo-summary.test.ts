import { test } from "node:test";
import assert from "node:assert/strict";
import { daysText, scheduleText } from "../../lib/promo-summary";

test("daysText: todos, seguidos, salteados y uno", () => {
  assert.equal(daysText([]), "Todos los días");
  assert.equal(daysText([0, 1, 2, 3, 4, 5, 6]), "Todos los días");
  assert.equal(daysText([1, 2, 3, 4, 5]), "Lunes a viernes");
  assert.equal(daysText([0, 5, 6]), "Viernes a domingo");
  assert.equal(daysText([1, 3, 5]), "Lunes, miércoles y viernes");
  assert.equal(daysText([0, 6]), "Sábado y domingo");
  assert.equal(daysText([4]), "Jueves");
});

test("scheduleText: con horario completo, parcial o sin horario", () => {
  assert.equal(scheduleText({ daysOfWeek: [1, 2, 3, 4, 5], startTime: "09:00", endTime: "22:00" }), "Lunes a viernes, 9:00 a 22:00");
  assert.equal(scheduleText({ daysOfWeek: [], startTime: "21:00", endTime: null }), "Todos los días, desde las 21:00");
  assert.equal(scheduleText({ daysOfWeek: [], startTime: null, endTime: "12:30" }), "Todos los días, hasta las 12:30");
  assert.equal(scheduleText({ daysOfWeek: [2], startTime: null, endTime: null }), "Martes");
});
