// Migas de pan de Administración: se arman solas con la URL, así ninguna
// pantalla interna se queda sin forma de regresar. La última miga puede
// llevar un nombre (cliente, empleado, proveedor) que pasa la página. Los
// nombres salen del menú (lib/navigation.ts) para que digan lo mismo.
import { flatSections, NAV_MODULES, SETTINGS_HREF } from "./navigation";

export type Crumb = { label: string; href: string | null };

// Segmentos que no están en el menú.
const LABELS: Record<string, string> = {
  ajustes: "Ajustes",
  etiquetas: "Etiquetas",
  lealtad: "Lealtad",
  ruta: "Hoja de ruta",
  ticket: "Ticket",
  turno: "Turno",
};

// Segmento con id: nombre genérico según la sección (si la página no pasa
// uno propio).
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

// Nombres del menú por ruta. Los módulos van al final para ganarle a su
// propia sección "Resumen"/"Órdenes" (la raíz del módulo se llama como él).
const NAV_LABELS = new Map<string, string>([
  ...NAV_MODULES.flatMap((m) => flatSections(m.children).map((c) => [c.href, c.label] as [string, string])),
  ...NAV_MODULES.map((m) => [m.href, m.label] as [string, string]),
]);

// "Nuevo"/"Nueva" dicen de qué, según la sección.
const NEW_LABELS: Record<string, string> = {
  clientes: "Nuevo cliente",
  empleados: "Nuevo empleado",
  proveedores: "Nuevo proveedor",
  compras: "Nueva orden de compra",
  conteos: "Nuevo conteo",
  transferencias: "Nueva transferencia",
};

// Todo /configuracion y lo demás de /administracion son secciones de
// Ajustes.
const SETTINGS_ROOT: Crumb = { label: "Ajustes", href: SETTINGS_HREF };

// Rutas intermedias que no son una página (no se enlazan).
const NOT_PAGES = [/^\/caja\/turno$/, /^\/caja\/turno\/[^/]+$/];

// null = sin migas: pantallas de primer nivel (la barra de módulos ya las
// muestra) y el POS.
export function buildCrumbs(pathname: string, current?: string | null): Crumb[] | null {
  const parts = pathname.split("/").filter(Boolean);
  if (pathname === SETTINGS_HREF) return null;
  if (parts[0] === "configuracion" || (parts[0] === "administracion" && parts.length > 1)) {
    const segment = parts[parts.length - 1];
    const label = current || NAV_LABELS.get(`/${parts.join("/")}`) || LABELS[segment] || safeDecode(segment);
    return [SETTINGS_ROOT, { label, href: null }];
  }
  if (parts.length < 2 || parts[0] === "pos") return null;
  return parts.map((segment, i) => {
    const href = `/${parts.slice(0, i + 1).join("/")}`;
    const last = i === parts.length - 1;
    const isNew = segment === "nuevo" || segment === "nueva";
    const known = NAV_LABELS.get(href) ?? (isNew ? NEW_LABELS[parts[i - 1]] : undefined) ?? LABELS[segment];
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
