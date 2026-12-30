# Nomada Café POS

Punto de venta para Nomada Café, construido para poder crecer hacia un ERP
ligero de alimentos y bebidas (compras, inventario multi-sucursal, reportes,
lealtad de clientes) sin rehacer el modelo de datos en cada fase.

**Decisión de arquitectura clave:** el inventario se descuenta por
ingrediente vía receta, nunca por producto terminado. Ver el porqué completo
en [`docs/adr-nomada-pos.md`](docs/adr-nomada-pos.md).

## Documentación

| Documento | Contenido |
|---|---|
| [`docs/adr-nomada-pos.md`](docs/adr-nomada-pos.md) | Decisiones de arquitectura (ADR-001) y stack tecnológico. |
| [`docs/roadmap.md`](docs/roadmap.md) | Fases 0–5 del proyecto y qué incluye cada una. |
| [`docs/pos-module.md`](docs/pos-module.md) | Cómo funciona el módulo POS ya construido: catálogo, carrito, venta, descuento de inventario. |
| [`docs/auditoria-2026-12-21.md`](docs/auditoria-2026-12-21.md) | Auditoría integral (tienda, POS, plataforma): hallazgos, correcciones y decisiones pendientes. |
| [`docs/devoluciones.md`](docs/devoluciones.md) | Devoluciones y cambios en caja: reembolso, vales de saldo a favor, merma, corte y reportes. |
| [`docs/gastos.md`](docs/gastos.md) | Gastos de operación (renta, sueldos, servicios), gastos fijos mensuales y utilidad neta. |
| [`docs/bitacora.md`](docs/bitacora.md) | Bitácora de Administración: quién cambió precios, configuración, empleados, caja, inventario; anulaciones y devoluciones. |
| [`docs/verificacion-dos-pasos.md`](docs/verificacion-dos-pasos.md) | Verificación en dos pasos (app de autenticación) para Administración, códigos de respaldo y sesiones abiertas. |
| [`docs/conciliacion-pagos.md`](docs/conciliacion-pagos.md) | Conciliación de pagos con tarjeta y transferencia contra la terminal y el banco; confirmar transferencias. |
| [`docs/recordatorios-recompra.md`](docs/recordatorios-recompra.md) | Recordatorios de recompra: ritmo personal por cliente, resultados y mensajes en la ficha del cliente. |
| [`docs/avisame.md`](docs/avisame.md) | "Avísame cuando llegue" en la tienda en línea: aviso por WhatsApp cuando vuelve la existencia. |
| [`docs/carritos-abandonados.md`](docs/carritos-abandonados.md) | Carritos sin terminar de la tienda en línea: lista, recordatorio por WhatsApp con link para recuperarlo y resultados. |
| [`docs/venta-complementaria.md`](docs/venta-complementaria.md) | "Combínalo con" y "Agrega a tu pedido" en la tienda en línea, a partir de lo que se compra junto. |
| [`docs/apartados.md`](docs/apartados.md) | Apartados en caja: primer abono, abonos, entrega con lo abonado y cancelación con saldo a favor. |
| [`docs/analitica-tienda.md`](docs/analitica-tienda.md) | Analítica propia de la tienda en línea: visitas, fuentes, embudo por producto y búsquedas sin resultado. |
| [`docs/calidad-catalogo.md`](docs/calidad-catalogo.md) | Calidad del catálogo: margen negativo o bajo, sin costo, caducados o por caducar, y fotos, descripción y existencia en la tienda. |
| [`docs/opiniones.md`](docs/opiniones.md) | Encuesta después de la entrega, opiniones con estrellas en la tienda, seguimiento de calificaciones bajas y moderación. |
| [`docs/ofertas-relampago.md`](docs/ofertas-relampago.md) | Ofertas relámpago de la tienda en línea: % por tiempo limitado, tope de piezas, cuenta regresiva y resultado por oferta. |
| [`docs/entregas-programadas.md`](docs/entregas-programadas.md) | Entregas programadas por zona: días de reparto, fecha elegida al pedir, "no se pudo entregar", reprogramar y hoja de ruta. |
| [`docs/precios-en-lote.md`](docs/precios-en-lote.md) | Cambio de precios en lote: %, monto o precio fijo con redondeo, vista previa con margen y deshacer. |
| [`docs/correccion-ventas.md`](docs/correccion-ventas.md) | Corregir una venta cobrada: forma de pago (con el turno abierto) y cliente (los puntos pasan al nuevo), con motivo y bitácora. |
| [`docs/kits.md`](docs/kits.md) | Kits por componentes: productos de Pet Shop armados con piezas que ya se venden; descuentan cada pieza y su existencia sale de las piezas. |
| [`docs/temporadas.md`](docs/temporadas.md) | Calendario de temporadas: fechas fuertes del año con aviso en el Resumen, ventas del año pasado y qué surtir. |
| [`docs/horas-pico.md`](docs/horas-pico.md) | Horas pico: mapa de calor por día y hora, horas para reforzar y rendimiento por cajero. |
| [`docs/buzon.md`](docs/buzon.md) | Buzón de quejas y sugerencias: formulario en la tienda, aviso a Slack y atención en Clientes → Buzón. |
| [`docs/checklists.md`](docs/checklists.md) | Checklists de apertura, cierre y revisión semanal: se marcan en el POS, se reinician solas y tienen historial. |
| [`docs/cajon.md`](docs/cajon.md) | Cajón de dinero conectado a la impresora de tickets: se abre al cobrar en efectivo y con botón (motivo en la Bitácora). |
| [`docs/limpieza-clientes.md`](docs/limpieza-clientes.md) | Clientes duplicados (fusionar sin perder historial), importar clientes desde CSV y etiquetas de clientes. |
| [`docs/papelera.md`](docs/papelera.md) | Papelera: productos, insumos, gastos, temporadas, colecciones y mascotas borrados se recuperan durante 30 días. |
| [`docs/registro-errores.md`](docs/registro-errores.md) | Registro de errores del sistema: fallas del servidor, tareas automáticas y pantallas, agrupadas, en Administración → Errores. |
| [`docs/mayoreo.md`](docs/mayoreo.md) | Mayoreo: precio por pieza desde una cantidad, o siempre para clientes mayoristas. |
| [`docs/quiz-tienda.md`](docs/quiz-tienda.md) | Quiz "¿Qué le compro?" de la tienda: preguntas sobre la mascota y productos recomendados. |
| [`docs/tienda-proximamente.md`](docs/tienda-proximamente.md) | Antes de abrir la tienda: "En construcción" con cuenta regresiva y registro, sin compras; abre sola en la fecha. |
| [`docs/mejoras-tienda.md`](docs/mejoras-tienda.md) | Una página por categoría para Google, marca de los productos, cambios y WhatsApp en la ficha, y redes sociales en el pie. |
| [`docs/pago-en-linea.md`](docs/pago-en-linea.md) | Pago en línea con Clip: cómo activarlo, 30 minutos para pagar, entrega en caja, reembolsos y conciliación. |
| [`docs/CONTINUE.md`](docs/CONTINUE.md) | Estado exacto del repo, qué falta, y cómo retomar el desarrollo. **Léelo primero si vas a seguir construyendo.** |

## Stack

Next.js 15 (App Router) + TypeScript · Prisma + PostgreSQL · Tailwind CSS +
componentes estilo shadcn/ui · Zustand · Supabase (planeado, aún no
integrado).

## Puesta en marcha

Requisitos: Node.js 20+, una base PostgreSQL accesible.

```bash
npm install

cp .env.example .env
# Edita .env con tu DATABASE_URL real (local o Supabase).

npx prisma migrate deploy   # aplica las migraciones existentes
npm run prisma:seed         # roles, permisos, sucursal y ubicaciones de stock
npm run prisma:seed-demo    # datos de demo: productos, recetas, empleados, turno abierto

npm run dev                 # http://localhost:3000
```

Empleados de demo para entrar al POS (selector por PIN — identifica rápido
quién opera en el mostrador, ver `docs/CONTINUE.md`):

- Ana — PIN `1234` (rol ADMINISTRADOR)
- Luis — PIN `5678` (rol BARISTA)

Para entrar a **Administración** (`/administracion`) hace falta login con
email + password, no PIN — solo Ana tiene una cuenta de demo con acceso:

- Ana — `ana@nomada.cafe` / `admin1234`

Administración y sus módulos son exclusivos del rol ADMINISTRADOR. Si tu base
se sembró antes de que Ana tuviera ese rol, vuelve a correr
`npm run prisma:seed-demo` (actualiza su rol sin borrar datos).

Las fechas, horas, cortes de día y promociones por horario usan la zona
horaria de la sucursal: `America/Mexico_City` por defecto, configurable con
`NEXT_PUBLIC_APP_TIME_ZONE` en `.env`.

## Scripts

| Script | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo. |
| `npm run build` / `npm run start` | Build y arranque de producción. |
| `npm run typecheck` | `tsc --noEmit`. |
| `npm run lint` | ESLint (config de Next.js). |
| `npm run prisma:generate` | Regenera el cliente de Prisma tras cambiar el schema. |
| `npm run prisma:migrate` | Crea/aplica una migración en desarrollo (`prisma migrate dev`). |
| `npm run prisma:studio` | UI de Prisma para explorar/editar datos. |
| `npm run prisma:seed` | Seed base: roles, permisos, sucursal principal, ubicaciones de stock. |
| `npm run prisma:seed-demo` | Seed de demo: ingredientes, productos, recetas, empleados, turno abierto, stock inicial. |
| `npm run test:e2e` | Suite Playwright + axe (requiere `npm run build`; usa la base `nomada_pos_test`, ver `e2e/README.md`). |

## Estructura del repo

```
app/                  Rutas (App Router): "/" login por PIN, "/pos" el POS
actions/              Server Actions (mutaciones): venta, apertura de turno, sesión
components/
  ui/                 Componentes base estilo shadcn/ui (sin Radix todavía)
  pos/                Componentes del módulo POS (carrito, catálogo, checkout)
  layout/             Sidebar de navegación entre módulos
lib/                  Cliente de Prisma, sesión, catálogo, utilidades, constantes
prisma/               schema.prisma, migraciones, seeds
docs/                 ADR, roadmap, documentación del módulo POS, handoff
```

## Verificado en este repo

`npm install`, `prisma generate`, `tsc --noEmit` y `next build` corren
limpios. Adicionalmente se probó el flujo completo contra una base
PostgreSQL real: migraciones aplicadas, seeds corridos, y una venta de
prueba (Latte Grande + shot extra + Capuccino Chico = $112.00) ejecutada
desde el navegador contra `createSale`, confirmando que el total y el
descuento de inventario por ingrediente (incluida la resolución recursiva
del ingrediente compuesto "jarabe de vainilla casero") son exactamente los
esperados por receta.
