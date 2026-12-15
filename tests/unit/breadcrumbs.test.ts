import { test } from "node:test";
import assert from "node:assert/strict";
import { buildCrumbs } from "../../lib/breadcrumbs";

test("primer nivel y POS no llevan migas", () => {
  assert.equal(buildCrumbs("/clientes"), null);
  assert.equal(buildCrumbs("/"), null);
  assert.equal(buildCrumbs("/pos/cuenta/abc"), null);
});

test("cliente: la última miga lleva su nombre y no es link", () => {
  assert.deepEqual(buildCrumbs("/clientes/ck123", "Ana López"), [
    { label: "Clientes", href: "/clientes" },
    { label: "Ana López", href: null },
  ]);
  assert.deepEqual(buildCrumbs("/clientes/nuevo"), [
    { label: "Clientes", href: "/clientes" },
    { label: "Nuevo", href: null },
  ]);
});

test("ids sin nombre usan el nombre de la sección; rutas que no son página no se enlazan", () => {
  assert.deepEqual(buildCrumbs("/compras/proveedores/ck9"), [
    { label: "Compras", href: "/compras" },
    { label: "Proveedores", href: "/compras/proveedores" },
    { label: "Proveedor", href: null },
  ]);
  assert.deepEqual(buildCrumbs("/caja/turno/ck1/cierre")?.map((c) => c.href), ["/caja", null, null, null]);
  assert.deepEqual(buildCrumbs("/configuracion/sitio-web"), [
    { label: "Administración", href: "/administracion" },
    { label: "Sitio web", href: null },
  ]);
});
