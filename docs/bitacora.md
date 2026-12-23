# Bitácora de Administración

**Dónde:** Administración → Bitácora (`/administracion/bitacora`). Solo el
rol ADMINISTRADOR con sesión de Administración.

Registra quién hizo qué y cuándo. Las entradas **no se pueden editar ni
borrar** desde el sistema.

## Qué se registra

| Tipo | Eventos |
| --- | --- |
| Sesiones | Entrada a Administración; email o contraseña incorrectos (con el email tecleado, nunca la contraseña); alguien sin rol de administrador que intenta entrar; acceso bloqueado por intentos (PIN o Administración). |
| Ventas | Anulación (quién autorizó, folio, monto, motivo); devolución (monto, forma, piezas); descuento manual (quién autorizó, monto, motivo). |
| Caja | Apertura (fondo); cierre (contado, esperado, diferencia y motivo); retiros e ingresos. |
| Empleados | Alta (rol); edición: nombre, email, rol, cajero, activo; cambio de PIN o contraseña (solo que cambió, nunca el valor); gafete. |
| Configuración | Cualquier pantalla de Configuración, Slack y WhatsApp: qué campo cambió, antes y después. Tokens, webhooks y contraseñas aparecen como "(oculto)". |
| Productos y precios | Cambios de precio (antes → después) en la tabla de variantes, la variante y el redondeo de Pet Shop; activar o archivar; borrar. |
| Descuentos y promociones | Alta y edición de códigos de descuento, combos y promociones. |
| Inventario | Ajustes manuales (antes → después y motivo); conteos físicos aprobados o rechazados; insumos borrados. |
| Compras | Órdenes recibidas o canceladas. |
| Gastos | Alta, edición (qué cambió) y gastos quitados. |

Cada entrada guarda también la IP de la petición, si la hay.

**No se registra:** ventas normales (ya están en Ventas), consultas,
altas de productos o insumos, recetas sin cambio de precio, ni el envío de
mensajes de WhatsApp.

## Pantalla

Filtros por tipo, por quién, por fechas y por texto (folio, producto,
motivo). Muestra 50 por página, de lo más reciente a lo más antiguo.
"Detalle" despliega la tabla de cambios (antes / después) y los datos
extra. Las entradas de ventas enlazan a la venta.

## Técnico

- Modelo `AuditLog` (`audit_logs`). Migración `20261223090000_bitacora`.
- `lib/audit.ts`:
  - `recordAudit(entry, tx?)`: dentro de una transacción se guarda o se
    revierte junto con el cambio. Fuera de una, un error de la bitácora no
    tumba la operación y solo se escribe en el log del servidor.
  - `auditSettings(sección, acción, snapshot?)` compara la configuración
    antes y después.
  - `audited(acción, describir, fn)` registra un resumen con los datos
    guardados.
- `lib/audit-shared.ts`: catálogo de acciones (`AUDIT_ACTIONS`) y
  `diffFields`, que oculta todo campo cuyo nombre parezca secreto (pin,
  password, token, secret, webhook, apikey, hash).
- Para registrar una acción nueva: agrega la clave a `AUDIT_ACTIONS` (el
  prefijo es la categoría) y llama `recordAudit`. No necesita migración.
- Ojo: en archivos `"use server"` no se pueden escribir funciones normales
  (no async) en línea dentro de `safeAction(...)`; Next las trata como
  acciones. Declara los describidores como funciones del módulo.
- Pruebas: `tests/unit/bitacora.test.ts`, `e2e/bitacora.spec.ts` y
  verificaciones en `e2e/devoluciones.spec.ts`.
