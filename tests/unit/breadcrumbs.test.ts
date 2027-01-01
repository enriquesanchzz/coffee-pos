import { test } from "node:test";
import assert from "node:assert/strict";
import { buildCrumbs } from "../../lib/breadcrumbs";

test("primer nivel y POS no llevan migas", () => {
  assert.equal(buildCrumbs("/clientes"), null);
  assert.equal(buildCrumbs("/"), null);
  assert.equal(buildCrumbs("/pos/cuenta/abc"), null);
  assert.equal(buildCrumbs("/administracion"), null);
  assert.equal(buildCrumbs("/administracion/ajustes"), null);
});

test("cliente: la última miga lleva su nombre y no es link", () => {
  assert.deepEqual(buildCrumbs("/clientes/ck123", "Ana López"), [
    { label: "Clientes", href: "/clientes" },
    { label: "Ana López", href: null },
  ]);
  assert.deepEqual(buildCrumbs("/clientes/nuevo"), [
    { label: "Clientes", href: "/clientes" },
    { label: "Nuevo cliente", href: null },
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
    { label: "Ajustes", href: "/administracion/ajustes" },
    { label: "Sitio web", href: null },
  ]);
});

test("nombres del menú, Ajustes con migas y 'Nuevo' con su sección", () => {
  assert.deepEqual(buildCrumbs("/configuracion"), [
    { label: "Ajustes", href: "/administracion/ajustes" },
    { label: "Datos del negocio", href: null },
  ]);
  assert.equal(buildCrumbs("/configuracion/caja")?.[1].label, "Caja y turnos");
  assert.equal(buildCrumbs("/configuracion/costos")?.[1].label, "Costos y precios");
  assert.equal(buildCrumbs("/compras/conteos/nuevo")?.[1].label, "Conteos físicos");
  assert.deepEqual(
    ["/compras/nueva", "/empleados/nuevo", "/compras/proveedores/nuevo", "/compras/conteos/nuevo", "/compras/transferencias/nueva"].map(
      (p) => buildCrumbs(p)?.at(-1)?.label
    ),
    ["Nueva orden de compra", "Nuevo empleado", "Nuevo proveedor", "Nuevo conteo", "Nueva transferencia"]
  );
  assert.equal(buildCrumbs("/compras/ck1")?.[0].label, "Compras");
});
