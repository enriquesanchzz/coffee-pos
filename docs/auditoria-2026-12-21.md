# Auditoría integral del sistema — 21/12/2026

Alcance: tienda en línea (patadeperro.club), POS y Caja, Administración y la
plataforma (base de datos, dependencias, pruebas, CI). Rama
`claude/friendly-goldberg-u883pq`.

## Método

1. **Línea base**: `npm ci`, tipos, ESLint, 120 pruebas unitarias y la suite
   e2e completa (Playwright + axe, 260 pruebas) contra un build de
   producción y una base PostgreSQL de prueba.
2. **Seguridad**: puerta pública (`server.js`), cada ruta de `app/api`, las
   86 Server Actions (revisión automática de que todas validen sesión,
   identidad y permiso), sesiones de empleados y de clientes, tokens
   públicos, subida de fotos, webhook de WhatsApp, exportación CSV.
3. **Dinero e inventario**: `createSale`, cuentas abiertas, anulaciones,
   descuentos, propinas, pagos divididos, movimientos de caja, apartados de
   la tienda.
4. **Tienda en línea**: pedido → apartado → cobro en caja → cancelación,
   precios, existencias, SEO, peso de las páginas.
5. **Plataforma**: índices de la base, dependencias (`npm audit`), CI.

## Línea base

| Revisión | Resultado |
|---|---|
| Tipos (`tsc`) | ✅ limpio |
| ESLint (`--max-warnings 0`) | ✅ limpio |
| Pruebas unitarias | ✅ 120/120 |
| e2e | ⚠️ 253/260 — las 7 fallas eran de la infraestructura de pruebas, no de la app (ver M5) |
| Server Actions | ✅ todas validan sesión + permiso; las que reciben `employeeId` lo comparan con la sesión |
| `npm audit --omit=dev` | ⚠️ 7 avisos, todos en herramientas de build (ver M6); quedan 6 que piden versión mayor |

## Hallazgos y estado

### Prioridad alta — corregidos

**A1. En caja se podía vender una pieza apartada por un pedido en línea.**
La tienda ofrece existencias − apartado, pero el POS revisaba solo las
existencias. Si quedaba una pieza y un cliente la pedía en línea, el
mostrador podía vendérsela a otra persona; al llegar el cliente, el pedido
ya no se podía cobrar ("No hay piezas suficientes").
*Corrección*: `findShortages` (`actions/pos.ts`) descuenta las piezas
apartadas por pedidos NUEVO/LISTO, salvo las del pedido que se está
cobrando. El aviso dice cuántas están apartadas
(`describePieceShortage`, `lib/stock.ts`).

**A2. El pedido en línea se cobraba al precio del momento, no al pedido.**
`loadOnlineOrderForPos` y `createSale` usaban el precio actual: si en
Productos subía el precio después de pedir, en caja se cobraba más de lo
que el cliente vio y aceptó (y de lo que dice su página del pedido). Riesgo
con Profeco (precio exhibido).
*Corrección*: `lib/online-order-price.ts`. Las piezas del pedido se cobran
al menor entre el precio del pedido y el actual; el envío, a la tarifa del
pedido. Lo aplican el cálculo previo, el cupón y el cobro (mismo número en
pantalla y en el servidor).

**A3. Sin índices en las tablas de mayor volumen.** `sales`, `sale_items`,
`sale_payments`, `sale_item_modifiers`, `inventory_movements`,
`cash_movements` y `shifts` no tenían índices (PostgreSQL no indexa las
llaves foráneas). Caja, reportes, historial de ventas, el corte y cada
anulación (que busca movimientos por `notes`) recorrían la tabla completa,
cada vez más lento con el uso.
*Corrección*: migración `20261222100000_indices_auditoria` (solo crea
índices; no toca datos).

### Prioridad media — corregidos

**M1. El servidor confiaba en el catálogo que mandaba el navegador.**
`resolveSaleItems` aceptaba variantes o productos dados de baja (un carrito
guardado en la tablet desde antes) y cualquier `modifierOptionId`, aunque
fuera de otro producto y con otro precio.
*Corrección*: modo `strict` para las líneas nuevas: variante y producto
activos (salvo las del pedido en línea que se cobra) y cada opción debe
ser de un grupo de esa variante. Las correcciones de cuentas abiertas
recalculan líneas ya guardadas sin ese filtro.

**M2. El cobro se quedaba en "Calculando…" sin explicar.** Si el cálculo
previo fallaba (producto dado de baja, falta un vaso o una conversión), el
botón quedaba deshabilitado sin mensaje. *Corrección*: el error se muestra
arriba del botón y este dice "No se puede cobrar".

**M3. Validación de montos.** Un descuento manual `NaN` pasaba los topes
(toda comparación con NaN es falsa) y la comparación "pagado = total" se
escribía de forma que un NaN la aprobaba; los retiros/ingresos de caja no
validaban número finito, tope, tipo ni largo del motivo. (Prisma rechaza
NaN al guardar, así que no había datos dañados, solo errores genéricos.)
*Corrección*: `manualDiscountValue`, comparación invertida, validaciones en
`actions/cash.ts` (tope $1,000,000, motivo ≤ 200).

**M4. Webhook de WhatsApp.** Un token de verificación vacío en
Configuración coincidía con `hub.verify_token` vacío y la comparación no
era de tiempo constante. *Corrección*: token vacío nunca verifica;
`timingSafeEqual`.

**M5. Pruebas e2e fuera de CI y 7 fallas de infraestructura.**
- Las pruebas que llaman funciones de `lib/` (cumpleaños, recordatorios)
  dependían de un `DATABASE_URL` en la terminal: `playwright.config.ts` ahora
  lo fija a la base de prueba (además evita que apunten a otra base).
- "Mi tarjeta" suponía una tarjeta existente; ahora crea la suya.
- Dos carreras: el aviso de pedido nuevo (el pedido se creaba antes de la
  primera consulta del contador) y una navegación cancelada por la
  redirección del POS al borrar la cookie.
- CI (`.github/workflows/ci.yml`): job `e2e` con PostgreSQL 16 desechable,
  build de producción y la suite completa; sube `test-results/` si falla.

**M6. Dependencias.** Ver la sección "Dependencias" abajo.

### Recomendaciones que requieren decisión del negocio (no aplicadas)

| # | Tema | Riesgo | Propuesta |
|---|---|---|---|
| R1 | **Apartado de piezas con pedidos falsos.** El pedido no verifica el teléfono; con 6 pedidos por IP por hora (hasta 50 piezas de cada producto) alguien puede dejar la tienda "agotada" hasta que caja cancele a mano. | Alto si alguien lo abusa | (a) Cancelar solos los pedidos NUEVO sin confirmar tras N horas (configurable); (b) tope de piezas por producto por pedido (p. ej. 5); (c) Cloudflare Turnstile en el pedido (ya estaba pendiente). |
| R2 | El tope global de 100 pedidos/hora protege la base pero un atacante con muchas IPs podría agotarlo y bloquear pedidos reales. | Medio | Mismo remedio que R1 (Turnstile). |
| R3 | El código de la tarjeta de lealtad funciona como credencial: con él se ve la tarjeta y se crea la primera contraseña de la cuenta si aún no tiene. Los códigos son `cuid()` (difíciles de adivinar, pero no criptográficos). | Bajo–medio | Códigos nuevos con `randomBytes`; para la primera contraseña desde la tarjeta, confirmar con un código por WhatsApp. |
| R4 | Sesiones de empleados sin versión: cambiar el password o el PIN no cierra las sesiones abiertas (desactivar al empleado sí). | Bajo | `sessionVersion` en `Employee`, como ya existe en clientes. |
| R5 | Cupón de monto fijo mayor que la cuenta: hoy da error en vez de descontar hasta el total. | UX | Topar al subtotal descontable. |
| R6 | HTTPS y red separada para el POS en el café (pendiente desde la auditoría de noviembre). | Medio | Ver `docs/CONTINUE.md` → Auditoría de seguridad. |
| R7 | Límites de intentos en memoria del proceso. | Bajo (una sola instancia) | Moverlos a la base si algún día hay varias instancias. |

## Dependencias

`npm audit --omit=dev` reporta avisos solo en herramientas que corren al
construir, no en lo que sirve la app a clientes:

- `postcss` dentro de `next` (lee CSS propio en el build). El arreglo que
  ofrece npm es Next 16 (cambio mayor): se recomienda planearlo aparte.
- `prisma` CLI → `@prisma/config` → `effect`/`deepmerge-ts`, y `semver`.

Aplicado: `next` y `eslint-config-next` 15.5.29 → 15.5.31 (último parche de
la 15.5) y `npm audit fix` sin cambios mayores (`semver` y otras
transitivas). Lo que queda pide versiones mayores: Next 16 (`postcss`) y
Prisma 7 (Prisma 6.19.3, la última 6.x, fija `effect` 3.21.0). Ambas
afectan solo al build y la CLI; se recomienda planear esas migraciones por
separado.

## Pruebas agregadas

- `tests/unit/auditoria-2026-12-21.test.ts`: precio del pedido (sube/baja,
  piezas usadas una vez, líneas con extras, variante repetida) y el texto de
  piezas apartadas.
- `e2e/auditoria-2026-12-21.spec.ts`: A1 (pieza apartada no se vende en
  mostrador), A2 (pedido cobrado al precio pedido tras subir el precio), M1
  y M2 (variante dada de baja con la cuenta abierta: el cobro explica por
  qué no se puede).

## Plan de acción

| Fase | Contenido | Estado |
|---|---|---|
| 1 | Línea base (build, tipos, lint, unitarias, e2e) | ✅ |
| 2 | Revisión de seguridad, dinero, tienda y plataforma | ✅ |
| 3 | Prioridad alta: A1, A2, A3 | ✅ |
| 4 | Prioridad media: M1–M6 | ✅ |
| 5 | Pruebas unitarias y e2e de cada corrección; suite completa 274/274 | ✅ |
| 6 | Decisiones del negocio: R1–R7 | ⏳ pendiente del dueño |

**Al desplegar**: `npx prisma migrate deploy` (crea los índices; en tablas
grandes puede tardar unos segundos y bloquea escrituras mientras tanto:
hacerlo fuera del horario de servicio) y `npm run build` antes de reiniciar
pm2.
