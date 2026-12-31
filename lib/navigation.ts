// Única fuente de la navegación: la usan la barra de módulos y su menú "Más"
// (components/layout/sidebar.tsx, nav-menus.tsx) y las pestañas internas de
// cada módulo.

export type NavChild = {
  href: string;
  label: string;
};

export type NavModule = {
  href: string;
  label: string;
  // Nombre corto para la barra de módulos.
  shortLabel?: string;
  icon: NavIconName;
  // Solo visibles para el rol ADMINISTRADOR (ver lib/session.ts
  // resolveRoleName()).
  adminOnly: boolean;
  // Además del rol, piden email y password (QA-016).
  needsPassword?: boolean;
  children?: NavChild[];
  // Otras rutas que también pertenecen al módulo (Administración incluye
  // las pantallas de /configuracion).
  alsoMatches?: string[];
};

export type NavIconName =
  | "pos"
  | "caja"
  | "pedidos"
  | "apartados"
  | "checklists"
  | "administracion"
  | "ventas"
  | "clientes"
  | "descuentos"
  | "promociones"
  | "reportes"
  | "compras"
  | "productos"
  | "inventario"
  | "empleados"
  | "configuracion";

export const COMPRAS_SECTIONS: NavChild[] = [
  { href: "/compras", label: "Órdenes" },
  { href: "/compras/proveedores", label: "Proveedores" },
  { href: "/compras/transferencias", label: "Transferencias" },
  { href: "/compras/conteos", label: "Conteos físicos" },
  { href: "/compras/gastos", label: "Gastos" },
];

export const REPORTES_SECTIONS: NavChild[] = [
  { href: "/reportes?view=utilidad", label: "Utilidad" },
  { href: "/reportes/conciliacion", label: "Conciliación" },
  { href: "/reportes?view=recetas", label: "Recetas" },
  { href: "/reportes?view=inventario", label: "Inventario" },
  { href: "/reportes?view=estadisticas", label: "Estadísticas" },
  { href: "/reportes/horas", label: "Horas pico" },
  { href: "/reportes?view=clientes", label: "Clientes" },
  { href: "/reportes?view=lealtad", label: "Lealtad" },
  { href: "/reportes/tienda", label: "Tienda en línea" },
];

// Secciones de Reportes que ve cada quien según sus permisos.
export function visibleReportSections(can: { utilidad: boolean; inventario: boolean; estadisticas: boolean }) {
  return REPORTES_SECTIONS.filter((s) => {
    if (s.href === "/reportes/conciliacion") return can.utilidad;
    if (s.href === "/reportes/tienda" || s.href === "/reportes/horas") return can.estadisticas;
    const view = s.href.split("view=")[1];
    if (view === "utilidad" || view === "recetas") return can.utilidad;
    if (view === "inventario") return can.inventario;
    return can.estadisticas;
  });
}

export const CLIENTES_SECTIONS: NavChild[] = [
  { href: "/clientes", label: "Clientes" },
  { href: "/clientes/mascotas", label: "Mascotas" },
  { href: "/clientes/recordatorios", label: "Recordatorios" },
  { href: "/clientes/avisame", label: "Avísame" },
  { href: "/clientes/carritos", label: "Carritos" },
  { href: "/clientes/opiniones", label: "Opiniones" },
  { href: "/clientes/buzon", label: "Buzón" },
  { href: "/clientes/cumpleanos", label: "Cumpleaños" },
  { href: "/clientes/lealtad", label: "Lealtad" },
  { href: "/clientes/limpieza", label: "Limpieza" },
];

// Administración = Resumen del día + Configuración dividida por tipo de
// ajuste (cada uno su pantalla). Un solo menú (dic 2026).
export const ADMINISTRACION_SECTIONS: NavChild[] = [
  { href: "/administracion", label: "Resumen" },
  { href: "/administracion/bitacora", label: "Bitácora" },
  { href: "/administracion/papelera", label: "Papelera" },
  { href: "/administracion/errores", label: "Errores" },
  { href: "/administracion/mi-cuenta", label: "Mi cuenta" },
  { href: "/configuracion", label: "Negocio" },
  { href: "/configuracion/cobro", label: "Cobro" },
  { href: "/configuracion/caja", label: "Caja y turnos" },
  { href: "/configuracion/checklists", label: "Checklists" },
  { href: "/configuracion/impuestos", label: "Impuestos" },
  { href: "/configuracion/descuentos", label: "Descuentos" },
  { href: "/configuracion/costos", label: "Costos y precios" },
  { href: "/configuracion/seguridad", label: "Seguridad" },
  { href: "/configuracion/apariencia", label: "Apariencia" },
  { href: "/configuracion/ticket", label: "Ticket" },
  { href: "/configuracion/sitio-web", label: "Sitio web" },
  { href: "/configuracion/diseno-tienda", label: "Diseño de tienda" },
  { href: "/configuracion/envios", label: "Envíos" },
  { href: "/configuracion/colecciones", label: "Colecciones" },
  { href: "/configuracion/whatsapp", label: "WhatsApp" },
  { href: "/configuracion/pago-en-linea", label: "Pago en línea" },
  { href: "/configuracion/slack", label: "Slack" },
];

export const NAV_MODULES: NavModule[] = [
  { href: "/pos", label: "Punto de Venta", shortLabel: "Vender", icon: "pos", adminOnly: false },
  { href: "/caja", label: "Caja", icon: "caja", adminOnly: false },
  { href: "/pedidos", label: "Pedidos en línea", shortLabel: "Pedidos", icon: "pedidos", adminOnly: false },
  { href: "/apartados", label: "Apartados", icon: "apartados", adminOnly: false },
  { href: "/checklists", label: "Checklists", icon: "checklists", adminOnly: false },
  {
    href: "/administracion",
    label: "Administración",
    icon: "administracion",
    adminOnly: true,
    needsPassword: true,
    children: ADMINISTRACION_SECTIONS,
    alsoMatches: ["/configuracion"],
  },
  { href: "/ventas", label: "Ventas", icon: "ventas", adminOnly: true, needsPassword: true },
  { href: "/clientes", label: "Clientes", icon: "clientes", adminOnly: true, needsPassword: true, children: CLIENTES_SECTIONS },
  { href: "/descuentos", label: "Códigos de descuento", icon: "descuentos", adminOnly: true, needsPassword: true },
  { href: "/promociones", label: "Promociones", icon: "promociones", adminOnly: true, needsPassword: true },
  { href: "/reportes", label: "Reportes", icon: "reportes", adminOnly: true, needsPassword: true, children: REPORTES_SECTIONS },
  { href: "/compras", label: "Compras", icon: "compras", adminOnly: true, needsPassword: true, children: COMPRAS_SECTIONS },
  { href: "/productos", label: "Productos", icon: "productos", adminOnly: true, needsPassword: true },
  { href: "/inventario", label: "Inventario", icon: "inventario", adminOnly: true, needsPassword: true },
  { href: "/empleados", label: "Empleados", icon: "empleados", adminOnly: true, needsPassword: true },
];

// Los que van en la barra; el resto está en "Más".
export const BAR_MODULES = NAV_MODULES.filter((mod) => !mod.adminOnly);

export function visibleModules(isAdmin: boolean) {
  return NAV_MODULES.filter((mod) => !mod.adminOnly || isAdmin);
}

function splitHref(href: string) {
  const [path, query = ""] = href.split("?");
  return { path, params: new URLSearchParams(query) };
}

// ¿La URL actual cae dentro de este módulo? (/compras/conteos/abc → Compras)
export function isInModule(pathname: string | null, mod: NavModule) {
  if (!pathname) return false;
  return [mod.href, ...(mod.alsoMatches ?? [])].some((href) => pathname === href || pathname.startsWith(`${href}/`));
}

// Sub-sección activa: la de prefijo de ruta más largo que coincida y, si
// la sub-sección lleva query (?view=X), que también coincida. Reportes sin
// ?view muestra su primera vista, así que se marca la primera.
export function activeChildHref(
  pathname: string | null,
  searchParams: URLSearchParams | null,
  children: NavChild[]
): string | null {
  if (!pathname) return null;
  let best: { href: string; length: number } | null = null;
  for (const child of children) {
    const { path, params } = splitHref(child.href);
    if (pathname !== path && !pathname.startsWith(`${path}/`)) continue;
    const queryMatches = [...params.entries()].every(([k, v]) => searchParams?.get(k) === v);
    if (!queryMatches) continue;
    if (!best || path.length > best.length) best = { href: child.href, length: path.length };
  }
  if (!best && children.length > 0) {
    const first = splitHref(children[0].href);
    const hasQuery = [...first.params.keys()].length > 0;
    const anyQueryPresent = [...first.params.keys()].some((k) => searchParams?.get(k));
    if (hasQuery && !anyQueryPresent && pathname === first.path) return children[0].href;
  }
  return best?.href ?? null;
}
