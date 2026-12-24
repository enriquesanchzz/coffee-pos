import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseChecklistInput,
  periodKeyFor,
  periodLabel,
  planItemChanges,
  progress,
  recentPeriods,
  weekStartKey,
} from "../../lib/checklists-shared";

test("periodo: el día o el lunes de la semana", () => {
  assert.equal(weekStartKey("2026-12-24"), "2026-12-21"); // jueves → lunes
  assert.equal(weekStartKey("2026-12-21"), "2026-12-21");
  assert.equal(weekStartKey("2026-12-27"), "2026-12-21"); // domingo
  assert.equal(weekStartKey("2027-01-01"), "2026-12-28"); // cruza el año
  assert.equal(periodKeyFor("DIARIA", "2026-12-24"), "2026-12-24");
  assert.equal(periodKeyFor("SEMANAL", "2026-12-24"), "2026-12-21");
  assert.deepEqual(recentPeriods("DIARIA", "2026-12-24", 3), ["2026-12-24", "2026-12-23", "2026-12-22"]);
  assert.deepEqual(recentPeriods("SEMANAL", "2026-12-24", 2), ["2026-12-21", "2026-12-14"]);
});

test("etiquetas del periodo", () => {
  assert.equal(periodLabel("DIARIA", "2026-12-24", "2026-12-24"), "Hoy, jue 24 dic");
  assert.equal(periodLabel("DIARIA", "2026-12-23", "2026-12-24"), "Ayer, mié 23 dic");
  assert.equal(periodLabel("DIARIA", "2026-12-20", "2026-12-24"), "dom 20 dic");
  assert.equal(periodLabel("SEMANAL", "2026-12-21", "2026-12-24"), "Esta semana (desde el lun 21 dic)");
  assert.equal(periodLabel("SEMANAL", "2026-12-14", "2026-12-24"), "Semana del 14 dic");
});

test("avance", () => {
  assert.deepEqual(progress(5, 2), { done: 2, total: 5, complete: false, percent: 40 });
  assert.deepEqual(progress(4, 6), { done: 4, total: 4, complete: true, percent: 100 });
  assert.equal(progress(0, 0).complete, false);
});

test("editor: valida y limpia los renglones", () => {
  assert.throws(() => parseChecklistInput({ name: "ab", frequency: "DIARIA", items: "x" }), /nombre/);
  assert.throws(() => parseChecklistInput({ name: "Apertura", frequency: "MENSUAL", items: "x" }), /cada cuándo/);
  assert.throws(() => parseChecklistInput({ name: "Apertura", frequency: "DIARIA", items: " \n " }), /al menos un punto/);
  const ok = parseChecklistInput({
    name: "  Apertura   de barra ",
    frequency: "DIARIA",
    items: "- Encender máquina\n\n• Limpiar  barra\nencender MÁQUINA\n",
  });
  assert.deepEqual(ok, { name: "Apertura de barra", frequency: "DIARIA", items: ["Encender máquina", "Limpiar barra"] });
  assert.throws(
    () => parseChecklistInput({ name: "Larga", frequency: "DIARIA", items: Array.from({ length: 31 }, (_, i) => `Punto ${i}`).join("\n") }),
    /Máximo 30/
  );
});

test("editor: conserva los puntos con el mismo texto", () => {
  const plan = planItemChanges(
    [
      { id: "a", label: "Encender máquina" },
      { id: "b", label: "Sacar basura" },
    ],
    ["Limpiar barra", "encender máquina"]
  );
  assert.deepEqual(plan, {
    keep: [{ id: "a", label: "encender máquina", sortOrder: 1 }],
    create: [{ label: "Limpiar barra", sortOrder: 0 }],
    remove: ["b"],
  });
});
