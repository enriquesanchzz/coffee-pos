import { test } from "node:test";
import assert from "node:assert/strict";
import { ADMIN_MODULES, flatSections, isAdminArea, isInModule, isSectionPage, SETTINGS_SECTIONS } from "../../lib/navigation";
import { auditDetail } from "../../lib/audit-shared";
import { seasonSentence } from "../../lib/seasons-shared";

test("cada pantalla de administración es de un solo módulo", () => {
  const hrefs = ADMIN_MODULES.flatMap((m) => [m.href, ...flatSections(m.children).map((s) => s.href.split("?")[0])]);
  for (const href of hrefs) assert.equal(ADMIN_MODULES.filter((m) => isInModule(href, m)).length, 1, href);
  assert.ok(isAdminArea("/clientes/abc"));
  for (const href of ["/pos", "/caja", "/pedidos", "/apartados", "/checklists", "/administracion/login", null]) assert.ok(!isAdminArea(href), String(href));
});

test("Ajustes tiene sus 21 secciones, sin repetir", () => {
  assert.equal(new Set(SETTINGS_SECTIONS.map((s) => s.href)).size, 21);
  assert.ok(isSectionPage("/configuracion/cobro"));
  assert.ok(isSectionPage("/clientes/buzon"));
  assert.ok(!isSectionPage("/compras/nueva"));
});

test("bitácora: antes y después, también anidados", () => {
  assert.deepEqual(auditDetail({ cambios: { telefono: { antes: null, despues: "55" } } }), {
    changes: [{ field: "telefono", before: "—", after: "55" }],
    extra: [],
  });
  assert.deepEqual(auditDetail({ variante: "v1", cambios: { Chico: { precio: { antes: 45, despues: 47.5 } } } }), {
    changes: [{ field: "Chico · precio", before: "45", after: "47.5" }],
    extra: [{ label: "variante", value: "v1" }],
  });
  assert.deepEqual(auditDetail({ antes: { a: 1, b: 2 }, despues: { a: 1, b: 3 }, motivo: "x" }), {
    changes: [{ field: "b", before: "2", after: "3" }],
    extra: [{ label: "motivo", value: "x" }],
  });
  assert.deepEqual(auditDetail({ cambios: { raro: "valor" }, activo: true }), {
    changes: [],
    extra: [
      { label: "raro", value: "valor" },
      { label: "activo", value: "Sí" },
    ],
  });
  assert.deepEqual(auditDetail(null), { changes: [], extra: [] });
});

test("temporada en una frase", () => {
  const base = { name: "Reyes", daysUntil: 0, daysLeft: 0 };
  assert.equal(seasonSentence({ ...base, status: "PROXIMA", daysUntil: 1 }), "Reyes empieza mañana");
  assert.equal(seasonSentence({ ...base, status: "PROXIMA", daysUntil: 3 }), "Reyes empieza en 3 días");
  assert.equal(seasonSentence({ ...base, status: "EN_CURSO" }), "Reyes termina hoy");
});
