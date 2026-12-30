// Bitácora de Administración (modelo AuditLog). Sin imports de servidor: lo
// usan la pantalla, las pruebas unitarias y lib/audit.ts.

export const AUDIT_CATEGORIES = {
  sesion: "Sesiones",
  ventas: "Ventas",
  caja: "Caja",
  empleados: "Empleados",
  configuracion: "Configuración",
  catalogo: "Productos y precios",
  descuentos: "Descuentos y promociones",
  inventario: "Inventario",
  compras: "Compras",
  gastos: "Gastos",
  pagos: "Conciliación de pagos",
  clientes: "Clientes",
  papelera: "Papelera",
  errores: "Errores del sistema",
} as const;

export type AuditCategory = keyof typeof AUDIT_CATEGORIES;

// Clave → [categoría, etiqueta]. La categoría es el prefijo de la clave.
export const AUDIT_ACTIONS = {
  "sesion.admin": "Entró a Administración",
  "sesion.admin_fallido": "Intento fallido de entrar a Administración",
  "sesion.bloqueada": "Acceso bloqueado por intentos fallidos",
  "sesion.mfa_fallido": "Código de verificación incorrecto",
  "sesion.mfa": "Cambió la verificación en dos pasos",
  "sesion.cerrar": "Cerró sesiones de Administración",
  "ventas.anular": "Anuló una venta",
  "ventas.devolucion": "Registró una devolución",
  "ventas.descuento_manual": "Autorizó un descuento manual",
  "ventas.correccion": "Corrigió una venta cobrada",
  "caja.abrir": "Abrió turno de caja",
  "caja.cerrar": "Cerró turno de caja",
  "caja.movimiento": "Retiro o ingreso de caja",
  "caja.cajon": "Abrió el cajón sin venta",
  "empleados.crear": "Dio de alta a un empleado",
  "empleados.editar": "Editó a un empleado",
  "empleados.gafete": "Cambió el gafete de un empleado",
  "configuracion.cambiar": "Cambió la configuración",
  "catalogo.precio": "Cambió precios",
  "catalogo.producto": "Cambió un producto",
  "catalogo.borrar": "Borró un producto",
  "catalogo.categoria": "Borró una categoría",
  "catalogo.mayoreo": "Cambió el precio de mayoreo",
  "catalogo.promocion": "Cambió el precio promocional",
  "descuentos.codigo": "Cambió un código de descuento",
  "descuentos.promocion": "Cambió una promoción o combo",
  "inventario.ajuste": "Ajustó inventario",
  "inventario.conteo": "Aprobó un conteo físico",
  "inventario.borrar": "Borró un insumo",
  "compras.recibir": "Recibió una orden de compra",
  "compras.cancelar": "Canceló una orden de compra",
  "gastos.crear": "Registró un gasto",
  "gastos.editar": "Editó un gasto",
  "gastos.quitar": "Quitó un gasto",
  "pagos.conciliar": "Concilió pagos del día",
  "pagos.desconciliar": "Quitó una conciliación",
  "pagos.confirmar": "Confirmó una transferencia",
  "pagos.desconfirmar": "Quitó la confirmación de una transferencia",
  "pedidos.pagoEnLinea": "Entró un pago en línea",
  "pedidos.reembolso": "Reembolsó un pago en línea",
  "apartados.crear": "Hizo un apartado",
  "apartados.abono": "Recibió un abono de apartado",
  "apartados.cancelar": "Canceló un apartado",
  "clientes.fusionar": "Fusionó clientes duplicados",
  "clientes.importar": "Importó clientes",
  "clientes.mayorista": "Marcó o quitó a un cliente como mayorista",
  "papelera.restaurar": "Restauró algo de la papelera",
  "papelera.borrar": "Borró para siempre algo de la papelera",
  "errores.resolver": "Marcó errores del sistema como resueltos",
  "errores.borrar": "Borró errores resueltos",
} as const;

export type AuditAction = keyof typeof AUDIT_ACTIONS;

export function auditCategory(action: string): AuditCategory | null {
  const prefix = action.split(".")[0];
  return prefix in AUDIT_CATEGORIES ? (prefix as AuditCategory) : null;
}

export function auditActionLabel(action: string) {
  return (AUDIT_ACTIONS as Record<string, string>)[action] ?? action;
}

// Nunca se guarda el valor de un campo secreto: solo que cambió.
const SECRET_KEY = /pin|password|contrase|token|secret|webhook|apikey|api_key|hash/i;
export const REDACTED = "(oculto)";

export type AuditValue = string | number | boolean | null;
export type AuditChange = { antes: AuditValue; despues: AuditValue };
export type AuditChanges = Record<string, AuditChange>;

function plain(value: unknown): AuditValue {
  if (value === null || value === undefined) return null;
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return value;
  if (value instanceof Date) return value.toISOString();
  // Prisma.Decimal y similares.
  if (typeof value === "object" && "toNumber" in value && typeof (value as { toNumber: unknown }).toNumber === "function") {
    return (value as { toNumber: () => number }).toNumber();
  }
  const text = JSON.stringify(value);
  return text.length > 300 ? `${text.slice(0, 297)}…` : text;
}

// Campos que cambiaron entre dos objetos (solo los de `keys`, o los de
// `after` si no se dan). Los secretos se registran como "(oculto)".
export function diffFields(
  before: Record<string, unknown> | null | undefined,
  after: Record<string, unknown> | null | undefined,
  keys?: string[]
): AuditChanges {
  const changes: AuditChanges = {};
  const fields = keys ?? Object.keys(after ?? {});
  for (const key of fields) {
    if (key === "updatedAt" || key === "createdAt") continue;
    const a = plain(before?.[key]);
    const b = plain(after?.[key]);
    if (a === b) continue;
    changes[key] = SECRET_KEY.test(key) ? { antes: REDACTED, despues: REDACTED } : { antes: a, despues: b };
  }
  return changes;
}

export function hasChanges(changes: AuditChanges) {
  return Object.keys(changes).length > 0;
}
