// Migas de pan de Administración: se arman solas con la URL, así ninguna
// pantalla interna se queda sin forma de regresar. La última miga puede
// llevar un nombre (cliente, empleado, proveedor) que pasa la página.

export type Crumb = { label: string; href: string | null };

const LABELS: Record<string, string> = {
  administracion: "Administración",
  ajustes: "Ajustes",
  apariencia: "Apariencia",
  caja: "Caja",
  clientes: "Clientes",
  cobro: "Cobro",
  compras: "Compras",
  configuracion: "Configuración",
  conteos: "Conteos",
  costos: "Costos",
  cumpleanos: "Cumpleaños",
  descuentos: "Descuentos",
  empleados: "Empleados",
  etiquetas: "Etiquetas",
  impuestos: "Impuestos",
  inventario: "Inventario",
  lealtad: "Lealtad",
  mascotas: "Mascotas",
  nueva: "Nueva",
  nuevo: "Nuevo",
  pedidos: "Pedidos",
  productos: "Productos",
  promociones: "Promociones",
  proveedores: "Proveedores",
  recordatorios: "Recordatorios",
  reportes: "Reportes",
  seguridad: "Seguridad",
  "sitio-web": "Sitio web",
  ticket: "Ticket",
  transferencias: "Transferencias",
  turno: "Turno",
  ventas: "Ventas",
  whatsapp: "WhatsApp",
};

// Segmento con id (no está en LABELS): nombre genérico según la sección.
const ID_LABELS: Record<string, string> = {
  clientes: "Cliente",
  compras: "Orden de compra",
  conteos: "Conteo",
  transferencias: "Transferencia",
  proveedores: "Proveedor",
  empleados: "Empleado",
  ventas: "Venta",
  turno: "Turno",
};

// Configuración vive dentro del módulo "Administración" (su resumen está
// en /administracion): la primera miga lleva ahí.
const ROOT_OVERRIDES: Record<string, Crumb> = {
  configuracion: { label: "Administración", href: "/administracion" },
};

// Rutas intermedias que no son una página (no se enlazan).
const NOT_PAGES = [/^\/caja\/turno$/, /^\/caja\/turno\/[^/]+$/];

// null = sin migas: pantallas de primer nivel (el menú lateral ya las
// muestra) y el POS.
export function buildCrumbs(pathname: string, current?: string | null): Crumb[] | null {
  const parts = pathname.split("/").filter(Boolean);
  if (parts.length < 2 || parts[0] === "pos") return null;
  return parts.map((segment, i) => {
    if (i === 0 && ROOT_OVERRIDES[segment]) return ROOT_OVERRIDES[segment];
    const href = `/${parts.slice(0, i + 1).join("/")}`;
    const last = i === parts.length - 1;
    const known = LABELS[segment];
    const label = last && current ? current : (known ?? ID_LABELS[parts[i - 1]] ?? safeDecode(segment));
    return { label, href: last || NOT_PAGES.some((r) => r.test(href)) ? null : href };
  });
}

function safeDecode(segment: string) {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}
