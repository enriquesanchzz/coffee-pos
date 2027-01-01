// Única fuente de la navegación: la usan la barra de módulos
// (components/layout/sidebar.tsx), las pestañas de cada módulo
// (section-nav.tsx), Ajustes y las migas de pan.

export type NavChild = {
  href: string;
  label: string;
  // Pestaña que junta varias pantallas (Mensajes, Opiniones): su href es la
  // primera.
  children?: NavChild[];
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
  // Otras rutas que también pertenecen al módulo (Ajustes incluye las
  // pantallas de /configuracion).
  alsoMatches?: string[];
  // Solo su propia dirección (Resumen: lo demás de /administracion es de
  // Ajustes).
  exact?: boolean;
  // En celular, la barra de administración solo lleva estos; los demás están
  // en Resumen, en "Administrar".
  inMobileBar?: boolean;
};

export type NavIconName =
  | "pos"
  | "caja"
  | "pedidos"
  | "apartados"
  | "checklists"
  | "resumen"
  | "ventas"
  | "clientes"
  | "descuentos"
  | "reportes"
  | "compras"
  | "productos"
  | "inventario"
  | "empleados"
  | "ajustes";

export const COMPRAS_SECTIONS: NavChild[] = [
  { href: "/compras", label: "Órdenes" },
  { href: "/compras/proveedores", label: "Proveedores" },
  { href: "/compras/transferencias", label: "Transferencias" },
  { href: "/compras/conteos", label: "Conteos físicos" },
  { href: "/compras/gastos", label: "Gastos" },
];

export const REPORTES_SECTIONS: NavChild[] = [
  { href: "/reportes?view=utilidad", label: "Utilidad" },
  { href: "/reportes?view=estadisticas", label: "Estadísticas" },
  { href: "/reportes/horas", label: "Horas pico" },
  { href: "/reportes/tienda", label: "Tienda en línea" },
  { href: "/reportes?view=clientes", label: "Clientes" },
  { href: "/reportes?view=lealtad", label: "Lealtad" },
  { href: "/reportes?view=inventario", label: "Inventario" },
  { href: "/reportes?view=recetas", label: "Recetas" },
  { href: "/reportes/conciliacion", label: "Conciliación" },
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
  {
    href: "/clientes/recordatorios",
    label: "Mensajes",
    children: [
      { href: "/clientes/recordatorios", label: "Recordatorios" },
      { href: "/clientes/avisame", label: "Avísame" },
      { href: "/clientes/carritos", label: "Carritos" },
      { href: "/clientes/cumpleanos", label: "Cumpleaños" },
    ],
  },
  {
    href: "/clientes/opiniones",
    label: "Opiniones",
    children: [
      { href: "/clientes/opiniones", label: "Opiniones" },
      { href: "/clientes/buzon", label: "Buzón" },
    ],
  },
  { href: "/clientes/lealtad", label: "Lealtad" },
  { href: "/clientes/limpieza", label: "Limpieza" },
];

export const DESCUENTOS_SECTIONS: NavChild[] = [
  { href: "/promociones", label: "Promociones" },
  { href: "/descuentos", label: "Códigos" },
  { href: "/promociones/relampago", label: "Ofertas relámpago" },
  { href: "/promociones/temporadas", label: "Temporadas" },
];

// Ajustes (/administracion/ajustes): cada sección es su propia pantalla.
// `keywords`: otras palabras con las que se puede buscar.
export type SettingsSection = NavChild & { keywords?: string };
export const SETTINGS_HREF = "/administracion/ajustes";
export const SETTINGS_GROUPS: { label: string; sections: SettingsSection[] }[] = [
  {
    label: "Negocio",
    sections: [
      { href: "/configuracion", label: "Datos del negocio", keywords: "nombre teléfono dirección zona horaria logo sucursal" },
      { href: "/configuracion/impuestos", label: "Impuestos", keywords: "IVA" },
      { href: "/configuracion/ticket", label: "Ticket", keywords: "imprimir impresora recibo" },
      { href: "/configuracion/apariencia", label: "Apariencia", keywords: "colores letra tema oscuro" },
    ],
  },
  {
    label: "Venta",
    sections: [
      { href: "/configuracion/cobro", label: "Cobro", keywords: "propinas métodos de pago tarjeta efectivo transferencia" },
      { href: "/configuracion/caja", label: "Caja y turnos", keywords: "corte fondo inicial cajón tolerancia" },
      { href: "/configuracion/checklists", label: "Checklists", keywords: "apertura cierre listas" },
      { href: "/configuracion/descuentos", label: "Descuentos", keywords: "descuento manual límite" },
      { href: "/configuracion/costos", label: "Costos y precios", keywords: "food cost recetas extras margen" },
    ],
  },
  {
    label: "Tienda en línea",
    sections: [
      { href: "/configuracion/sitio-web", label: "Sitio web", keywords: "registro tienda tarjeta" },
      { href: "/configuracion/diseno-tienda", label: "Diseño de tienda", keywords: "banners portada" },
      { href: "/configuracion/colecciones", label: "Colecciones", keywords: "grupos de productos" },
      { href: "/configuracion/envios", label: "Envíos", keywords: "zonas reparto entrega colonias" },
      { href: "/configuracion/pago-en-linea", label: "Pago en línea", keywords: "Clip tarjeta" },
    ],
  },
  {
    label: "Avisos",
    sections: [
      { href: "/configuracion/whatsapp", label: "WhatsApp", keywords: "mensajes plantillas" },
      { href: "/configuracion/slack", label: "Slack", keywords: "canal pedidos" },
    ],
  },
  {
    label: "Seguridad y registro",
    sections: [
      { href: "/administracion/mi-cuenta", label: "Mi cuenta", keywords: "verificación en dos pasos contraseña sesiones" },
      { href: "/configuracion/seguridad", label: "Seguridad", keywords: "bloqueo intentos sesión PIN" },
      { href: "/administracion/bitacora", label: "Bitácora", keywords: "historial cambios quién" },
      { href: "/administracion/papelera", label: "Papelera", keywords: "borrados restaurar" },
      { href: "/administracion/errores", label: "Errores", keywords: "fallas sistema" },
    ],
  },
];
export const SETTINGS_SECTIONS: NavChild[] = SETTINGS_GROUPS.flatMap((g) => g.sections.map(({ href, label }) => ({ href, label })));

export const NAV_MODULES: NavModule[] = [
  { href: "/pos", label: "Punto de Venta", shortLabel: "Vender", icon: "pos", adminOnly: false },
  { href: "/caja", label: "Caja", icon: "caja", adminOnly: false },
  { href: "/pedidos", label: "Pedidos en línea", shortLabel: "Pedidos", icon: "pedidos", adminOnly: false },
  { href: "/apartados", label: "Apartados", icon: "apartados", adminOnly: false },
  { href: "/checklists", label: "Checklists", icon: "checklists", adminOnly: false },
  { href: "/administracion", label: "Resumen", icon: "resumen", adminOnly: true, needsPassword: true, exact: true, inMobileBar: true },
  { href: "/ventas", label: "Ventas", icon: "ventas", adminOnly: true, needsPassword: true, inMobileBar: true },
  { href: "/clientes", label: "Clientes", icon: "clientes", adminOnly: true, needsPassword: true, children: CLIENTES_SECTIONS },
  { href: "/productos", label: "Productos", icon: "productos", adminOnly: true, needsPassword: true, inMobileBar: true },
  { href: "/inventario", label: "Inventario", icon: "inventario", adminOnly: true, needsPassword: true },
  { href: "/compras", label: "Compras", icon: "compras", adminOnly: true, needsPassword: true, children: COMPRAS_SECTIONS },
  {
    href: "/promociones",
    label: "Descuentos",
    icon: "descuentos",
    adminOnly: true,
    needsPassword: true,
    children: DESCUENTOS_SECTIONS,
    alsoMatches: ["/descuentos"],
  },
  { href: "/reportes", label: "Reportes", icon: "reportes", adminOnly: true, needsPassword: true, children: REPORTES_SECTIONS, inMobileBar: true },
  { href: "/empleados", label: "Empleados", icon: "empleados", adminOnly: true, needsPassword: true },
  {
    href: SETTINGS_HREF,
    label: "Ajustes",
    icon: "ajustes",
    adminOnly: true,
    needsPassword: true,
    children: SETTINGS_SECTIONS,
    alsoMatches: ["/configuracion", ...SETTINGS_SECTIONS.map((s) => s.href).filter((href) => href.startsWith("/administracion/"))],
  },
];

// La barra al vender y la de administración ("Más" lleva de una a otra).
export const BAR_MODULES = NAV_MODULES.filter((mod) => !mod.adminOnly);
export const ADMIN_MODULES = NAV_MODULES.filter((mod) => mod.adminOnly);

export function isAdminArea(pathname: string | null) {
  return ADMIN_MODULES.some((mod) => isInModule(pathname, mod));
}

// Todas las pantallas de un módulo, también las que están dentro de otra
// pestaña.
export function flatSections(sections: NavChild[] = []): NavChild[] {
  return sections.flatMap((s) => s.children ?? [s]);
}

// Pantallas que ya dicen dónde están con su pestaña o su botón de regresar:
// no llevan migas.
const SECTION_PATHS = new Set([
  ...NAV_MODULES.flatMap((mod) => flatSections(mod.children).map((s) => splitHref(s.href).path)),
  SETTINGS_HREF,
]);
// Ventas, Clientes y Compras: el detalle se abre junto a su lista, sin migas.
const LIST_DETAIL = /^\/(ventas|clientes|compras)\/(?!nuev[oa]$)[^/]+$/;
export function isSectionPage(pathname: string | null) {
  return !!pathname && (SECTION_PATHS.has(pathname) || LIST_DETAIL.test(pathname));
}

function splitHref(href: string) {
  const [path, query = ""] = href.split("?");
  return { path, params: new URLSearchParams(query) };
}

// ¿La URL actual cae dentro de este módulo? (/compras/conteos/abc → Compras)
export function isInModule(pathname: string | null, mod: NavModule) {
  if (!pathname) return false;
  if (mod.exact) return pathname === mod.href;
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
