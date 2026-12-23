import { test } from "node:test";
import assert from "node:assert/strict";
import { auditActionLabel, auditCategory, diffFields, hasChanges, REDACTED } from "../../lib/audit-shared";

test("diffFields solo regresa lo que cambió", () => {
  const changes = diffFields({ name: "Latte", price: 55, isActive: true }, { name: "Latte", price: 60, isActive: true });
  assert.deepEqual(changes, { price: { antes: 55, despues: 60 } });
});

test("diffFields convierte Decimal y Date a valores simples", () => {
  const decimal = (n: number) => ({ toNumber: () => n });
  const changes = diffFields(
    { amount: decimal(10), at: new Date("2026-12-01T00:00:00Z") },
    { amount: decimal(12.5), at: new Date("2026-12-01T00:00:00Z") }
  );
  assert.deepEqual(changes, { amount: { antes: 10, despues: 12.5 } });
});

test("diffFields nunca guarda el valor de un secreto", () => {
  const changes = diffFields(
    { pin: "hash-a", passwordHash: "x", accessToken: "t1", webhookUrl: "https://a", name: "A" },
    { pin: "hash-b", passwordHash: "y", accessToken: "t2", webhookUrl: "https://b", name: "A" }
  );
  for (const key of ["pin", "passwordHash", "accessToken", "webhookUrl"]) {
    assert.deepEqual(changes[key], { antes: REDACTED, despues: REDACTED }, key);
  }
  assert.equal(hasChanges(changes), true);
  assert.equal(JSON.stringify(changes).includes("hash-b"), false);
});

test("diffFields ignora updatedAt y trata null/undefined igual", () => {
  const changes = diffFields(
    { updatedAt: new Date(1), note: null },
    { updatedAt: new Date(2), note: undefined }
  );
  assert.equal(hasChanges(changes), false);
});

test("diffFields recorta valores largos", () => {
  const changes = diffFields({ guide: [] }, { guide: Array.from({ length: 100 }, (_, i) => `talla-${i}`) });
  assert.ok(String(changes.guide.despues).length <= 300);
});

test("categoría y etiqueta salen de la clave", () => {
  assert.equal(auditCategory("ventas.anular"), "ventas");
  assert.equal(auditCategory("nada.raro"), null);
  assert.equal(auditActionLabel("caja.cerrar"), "Cerró turno de caja");
  assert.equal(auditActionLabel("desconocida"), "desconocida");
});
