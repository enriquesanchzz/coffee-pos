import { test } from "node:test";
import assert from "node:assert/strict";
import { countByKind, daysLeft, daysLeftLabel, snapshotRow, trashExpiry, TRASH_DAYS } from "../../lib/trash-shared";

test("vence a los 30 días y cuenta los que quedan", () => {
  const deleted = new Date("2026-12-01T10:00:00Z");
  const expires = trashExpiry(deleted);
  assert.equal(TRASH_DAYS, 30);
  assert.equal(expires.toISOString(), "2026-12-31T10:00:00.000Z");
  assert.equal(daysLeft(expires, deleted), 29);
  assert.equal(daysLeftLabel(expires, new Date("2026-12-30T09:00:00Z")), "Queda 1 día");
  assert.equal(daysLeftLabel(expires, new Date("2026-12-31T09:00:00Z")), "Se borra hoy");
  assert.equal(daysLeftLabel(expires, new Date("2027-01-05T00:00:00Z")), "Se borra hoy");
  assert.equal(daysLeftLabel(expires, new Date("2026-12-11T10:00:00Z")), "Quedan 19 días");
});

test("la copia guarda fechas y montos como texto", () => {
  const decimal = { toJSON: () => "45.50" };
  assert.deepEqual(snapshotRow({ id: "x", date: new Date("2026-12-24T00:00:00Z"), amount: decimal, notes: null }), {
    id: "x",
    date: "2026-12-24T00:00:00.000Z",
    amount: "45.50",
    notes: null,
  });
});

test("conteo por tipo", () => {
  const counts = countByKind([{ kind: "GASTO" }, { kind: "GASTO" }, { kind: "PRODUCTO" }, { kind: "OTRO" }]);
  assert.equal(counts.GASTO, 2);
  assert.equal(counts.PRODUCTO, 1);
  assert.equal(counts.MASCOTA, 0);
});
