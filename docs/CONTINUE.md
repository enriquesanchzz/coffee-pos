# Cómo continuar este proyecto

Léelo antes de seguir desarrollando. Resume el estado real del repo, qué se
verificó y qué falta, para que cualquiera (incluyendo otra sesión de
Claude Code) pueda retomarlo sin arqueología.

## Producción en Windows

Desde el 29 de diciembre de 2026 producción corre en una computadora con
Windows 10, no en la Mac. La Mac es solo para desarrollar. **Las reglas
vigentes están en [`CLAUDE.md`](../CLAUDE.md)**: dónde corre, cómo se publica,
qué está prohibido en la Mac, base de datos, rutas públicas y secretos.

- **Publicar:** hacer merge a `main`. Windows publica solo cuando la CI pasa,
  con la tienda cerrada, y aplica las migraciones.
- **Histórico:** todo lo que abajo mencione pm2 (`pm2 restart coffee-pos`),
  `~/.coffee-pos-scripts/backup-db.sh`, launchd, Homebrew,
  `~/.cloudflared/config.yml` o `~/.coffee-pos-data` describe la instalación
  anterior en la Mac. Se conserva como registro; no seguir esos pasos.

| Antes, en la Mac (histórico) | Ahora, en Windows |
|---|---|
| pm2, proceso `coffee-pos`, `npm start` | Tarea `PataDePerro-POS`: `node --env-file=C:\PataDePerro\servidor.env server.js` |
| `git pull`, migrar, compilar y `pm2 restart` a mano | Tarea `PataDePerro-Actualizar` |
| `~/.coffee-pos-scripts/backup-db.sh` con launchd | Tarea `PataDePerro-Respaldo` |
| `cloudflared` de Homebrew, `~/.cloudflared/config.yml` | Tarea `PataDePerro-Tunel`, `C:\PataDePerro\tunel\config.yml` |
| Fotos en `~/.coffee-pos-data/uploads` | Carpeta de `UPLOAD_DIR` |
| Variables en `.env` | `C:\PataDePerro\servidor.env` |

## Estado actual (resumen)

| Pieza | Estado |
|---|---|
| Modelo de datos (Prisma, 27 modelos) | ✅ Completo desde Fase 0, ajustado en Fase 1. |
| Seed base (roles/permisos/sucursal) | ✅ `prisma/seed.ts`. |
| Módulo **POS** (login por PIN, catálogo, carrito, venta, descuento de inventario) | ✅ Construido y verificado en este repo. |
| Seed de demo (productos, recetas, empleados, turno) | ✅ `prisma/seed-demo.ts`. |
| Módulo **Caja** (doble confirmación de apertura/cierre, corte, retiros/ingresos) | ✅ Construido. Doble confirmación ahora valida permiso real (`CAJA_ABRIR`/`CAJA_CERRAR`), no solo "empleado distinto" — ver sección Administración abajo. |
| Módulo **Inventario** (consulta, ajustes) | ✅ Construido (`/inventario`). Alertas de caducidad (`IngredientBatch.expirationDate`) no incluidas — no hay lotes sembrados con fecha todavía. |
| UI de **Recetas** (alta de producto+receta, edición versionada) | ✅ Construido, luego reemplazado por el Módulo Productos (`/productos`) — ver más abajo. |
| **Administración** (auth real, gestión de empleados/roles, permisos reales) | ✅ Construido (`/administracion`). Ver sección dedicada abajo. |
| Módulo **Compras** — Proveedores + Órdenes de compra (Fase 2) | ✅ Construido y mergeado a `main` (PR #3). |
| **Transferencias + Conteos físicos** (resto de Fase 2) | ✅ Construido y mergeado a `main` (PR #4, `/compras/transferencias`, `/compras/conteos`). |
| Módulo **Reportes** (Fase 3) | ✅ Construido y mergeado a `main` (PR #5, `/reportes`). |
| **Clientes + Lealtad + Descuentos** (Fase 4) | ✅ Construido (`/clientes`, rama `feature/modulo-clientes`). Ver sección dedicada abajo. |
| **Cambios Punto de Venta** (categorías verticales, imagen, extras libres, notas, Frío/Caliente, sustitución real, búsqueda de cliente) | ✅ Construido (rama `cambios-punto-venta`). Ver sección dedicada abajo. |
| **Reskin visual del POS** (estilo "Purr'Coffee": tarjetas con selección rápida, tipo de orden, buscador) | ✅ Construido (rama `pos-reskin-purrcoffee`). Ver sección dedicada abajo. |
| **Menú real de LAPSO** (68 productos reales reemplazan el catálogo de demo) | ✅ Sembrado (`prisma/seed-lapso.ts`). Ver sección dedicada abajo. |
| **Mejoras avanzadas de POS** (subcategorías, búsqueda global, Frío/Caliente/tipo de leche reales, mesa, cliente/domicilio inline, código de lealtad, nota de transferencia) | ✅ Construido (rama `pos-mejoras-avanzadas`). Ver sección dedicada abajo. |
| **Módulo Productos** (antes Recetas: temperatura/tamaño/vaso reales, tipo de leche y extras editables desde la UI, merch/souvenirs/tarjetas, agregar variante) | ✅ Construido (rama `modulo-productos`). Ver sección dedicada abajo. |
| **Productos + POS 2** (navegación tipo tarjetas en ambas pantallas, costo/precio sugerido, íconos de categoría, cuentas abiertas de Mesa, defaults/medidas estándar, 2 bugs de stepper) | ✅ Construido (rama `productos-pos-mejoras-2`). Ver sección dedicada abajo. |
| **Tarjeta de lealtad pública + cupón de bienvenida** (`/lealtad/[code]`, QR, cupón de 10% de un solo uso, link de WhatsApp) | ✅ Construido (rama `tarjeta-lealtad-publica`). Envío real por WhatsApp API y pases nativos de Apple/Google Wallet **no** incluidos — requieren cuentas de terceros que el negocio no tiene. Ver sección dedicada abajo. |
| Multi-sucursal en UI (Fase 5) | ⚪ No construido. `DEFAULT_BRANCH_ID` fijo en `lib/constants.ts`. |

## Configuración del sistema (Configuración → 10 secciones)

Reglas del negocio que estaban fijas en el código ahora se ajustan en
Configuración, una pantalla por tipo (`CONFIGURACION_SECTIONS` en
`lib/navigation.ts`, mismo esquema de columna que el POS):

| Sección | Ajustes | Dónde se aplican |
|---|---|---|
| Negocio (`/configuracion`) | nombre, teléfono, dirección, zona horaria | login, menú, título, tarjeta de lealtad, WhatsApp; `lib/time.ts` |
| Cobro | propinas sugeridas, umbral de propina alta, métodos de pago, billetes rápidos | checkout; el servidor rechaza métodos desactivados |
| Caja y turnos | hora de cambio Matutino→Vespertino, fondo sugerido, tolerancia del corte | apertura y cierre de turno (`actions/shift.ts`) |
| Impuestos | NINGUNO / INCLUIDO + tasa | checkout, comprobante, `Sale.taxAmount`, reporte de Utilidad |
| Descuentos | tope del descuento manual (% del subtotal) | checkout y `actions/pos.ts` |
| Lealtad | modo (tarjetas separadas / puntos globales), puntos por $100 en Cafetería y en Pet Shop, reiniciar al último nivel, cupón de bienvenida, niveles por programa con recompensa | `lib/loyalty-points.ts`, `createCustomer`, ticket, `/lealtad/[code]` |
| Inventario | política de venta con faltantes (CONFIRMAR / GERENTE / BLOQUEAR), mínimos por insumo (`ReorderPoint`) | checkout/cuentas, Inventario, Dashboard |
| Costos y precios | % de food cost objetivo | precio sugerido |
| Seguridad | intentos de PIN, minutos de bloqueo, duración de sesión | `lib/rate-limit.ts`, `lib/session.ts` (`issuedAt`) |
| Apariencia | tema | `app/layout.tsx` |

Convenciones:

- Los valores viven como columnas de `Branch` (migración
  `20261007010000_system_settings`). **Léelos siempre con
  `getBusinessSettings()`** (`lib/settings.ts`, aplica defaults); en
  componentes cliente usa `useBusinessSettings()`
  (`components/layout/business-settings-context.tsx`, lo llena
  `app/layout.tsx`). Defaults y etiquetas en `lib/settings-shared.ts`.
- **Zona horaria**: `lib/time.ts` ya no es constante. `syncAppTimeZone()`
  se llama en `app/layout.tsx`, en `getSessionEmployeeId()` y en
  `safeAction` antes de cada acción; en el navegador lo aplica
  `TimeZoneSync`.
- El IVA solo se **desglosa** (precios con IVA incluido, como exige la ley
  para el precio al público): el total cobrado no cambia.
- Cada sección tiene "Restaurar valores originales"
  (`resetSettingsSection`). Las pruebas están en `e2e/configuracion.spec.ts`
  y restauran los valores al terminar.

## Pet Shop: códigos de barras, existencias y caducidad (diciembre 2026, rama `petshop-inventario-codigos`)

- **Productos** separa Cafetería | Pet Shop (por `ProductCategory.businessUnit`).
- **Inventario por variante** (`lib/pet-stock.ts`): cada variante de un
  producto de **reventa** de Pet Shop tiene su artículo de inventario
  (`ProductVariant.stockItemId` → `Ingredient`, categoría "Pet Shop", 1
  PIEZA por venta). `ensurePetStockItems()` los crea/sincroniza (nombre,
  activo, caducidad) al guardar productos y al abrir Productos/Inventario.
  `resolveSaleItems` descuenta la pieza, así que faltantes, anulación,
  Compras, conteos, ajustes y mínimos funcionan igual que con insumos. No
  aparecen en los selectores de recetas ni de extras (`retailVariant: null`).
- **Código de barras** (`ProductVariant.barcode`, único): el del fabricante
  o uno interno EAN-13 prefijo 20 (`lib/barcode.ts`). Etiquetas a demanda:
  "Imprimir etiqueta" en la variante imprime **una** por clic. Página en
  `/productos/etiquetas?items=id:n,…&size=50x25` (`lib/label-sizes.ts`,
  SVG con `bwip-js`; tipos en `types/bwip-js.d.ts`).
- **Comestible** (`Product.tracksExpiration`): la entrada rápida
  ("Agregar existencias", `actions/pet-shop.ts`) y la recepción de Compras
  exigen caducidad. Lo que hay se reparte por caducidad asumiendo que sale
  primero lo que entró primero (`getVariantStockInfo`); se marca lo vencido
  y lo que caduca en 30 días (`lib/pet-expiry.ts`).
- **POS**: escanear el código (lector tipo teclado) agrega la variante
  (`use-barcode-scanner.ts`; sin foco o en el buscador del menú).
- Migración `20261201100000_petshop_codigos_inventario`; e2e en
  `e2e/petshop.spec.ts`.

## PIN por venta y tarjeta de empleado (noviembre 2026, rama `pin-por-venta`)

- **Configuración → Seguridad → "Pedir PIN o tarjeta en cada venta"**
  (`Branch.requirePinPerSale`, encendido por default). La sesión lleva
  `posIdentified` (lib/session.ts): entrar con PIN/tarjeta/password lo
  pone; `createSale`, `openTab`, `addItemsToTab` y `closeTab` lo consumen al
  terminar (`consumePosIdentification`), y esas acciones más
  `removeTabItem`/`updateTabItemQuantity` lo exigen (`assertPosIdentified`,
  después del chequeo de reintento idempotente). Sin identificación, el POS
  se cubre con "¿Quién atiende esta venta?" (capa en `pos-workspace.tsx`,
  que espera a que se cierre el aviso de "Venta registrada" para no tapar
  el cambio a entregar); errores de PIN van a `/?venta=1`.
- **Tarjeta de empleado**: `Employee.badgeCode` ("E-" + 10 caracteres,
  `lib/badge.ts`), distinto del PIN. Se genera/reemplaza/quita en
  Empleados → editar, y se imprime en `/empleados/[id]/tarjeta` (QR, el
  mismo tipo de lector de las tarjetas de lealtad). `findEmployeeForLogin`
  acepta PIN o tarjeta **solo para identificarse**; `findEmployeeByPin`
  (autorizar descuentos, anulaciones, caja, conteos) sigue siendo solo PIN.
- E2E: `prepare-db.mjs` apaga el ajuste para la suite;
  `e2e/pin-por-venta.spec.ts` lo enciende.
- Migración `20261128100000_pin_por_venta`.

## Auditoría UI/UX del flujo de venta (noviembre 2026, rama `ui-quick-wins`)

Hechos los 8 quick wins (pruebas en `e2e/ui-quick-wins.spec.ts`):

- Botón final del cobro de 48 px con monto y método ("Cobrar $90.00 en
  efectivo", "Faltan $12.00", "Cobrar $90.00 en 2 pagos"). En Playwright
  se busca con `/^(Cobrar \$|Faltan \$|Calculando…|Cobrando…)/`.
- +/− y papelera del carrito con `aria-label` ("Quitar uno de…", "Agregar
  uno de…", "Quitar … de la cuenta"); cantidad en 16 px.
- "Total" del carrito → "Subtotal" (descuentos y propina se aplican al cobrar).
- Errores de POS/Caja con `<Alert variant="error">`; nada de error en 12 px.
- Alergias con ícono `TriangleAlert` (sin emoji) y la acción a seguir.
- "Cancelar cuenta" como botón ghost rojo, separado de "Salir".
- "Imprimir cuenta" siempre activo: con ronda pendiente pregunta, la agrega
  y abre la pre-cuenta (la pestaña se abre en el clic por los bloqueadores).
- Estados de carga con "…" (un carácter). Textos de MC-02/MC-03/MC-04 y del
  aviso sin conexión.

**MF-1 y MF-2 (rama `ui-sistema-base`):**

- Tokens `success`/`warning` (+ `-foreground`, `-muted`) en `globals.css`
  y `tailwind.config.ts`, claro y oscuro, todos ≥ 4.5:1 como texto (el
  valor propuesto en el documento, `38 92% 45%`, daba 2.5:1 y se ajustó).
  Cero clases `emerald-*`/`amber-*` en la app: usar `text-success`,
  `bg-warning-muted`, etc. El aviso "Sin conexión" de la barra de sesión
  (siempre oscura) lleva `class="dark"` para tomar los valores oscuros.
- `components/ui/`: `SegmentedControl` + `SegmentedButton` (un solo estilo
  de seleccionado: `primary/10` + contorno de 2 px), `QuantityStepper`,
  `Textarea`, `FieldError`. Se usan en tipo de orden, tamaño, temperatura,
  modificadores, cupones, descuento, propina (también en pago dividido),
  método de pago, origen del domicilio y tipo de movimiento de caja.
  `posAccentBorderClass` se eliminó.
- Desviación del documento: el selector usa botones con `aria-pressed`
  dentro de `role="group"`, no `role="radio"`, para que las pruebas y
  `addProduct` sigan encontrándolos como botones.
- Con efectivo sin capturar, el botón final dice "Faltan $X" (antes decía
  "Cobrar $X" deshabilitado).

**MF-4, panel de cobro por zonas (rama `ui-cobro-zonas`)** en
`checkout-form.tsx`:

- A (fija arriba): Atrás, contexto ("Mesa 4", "Para llevar · Juan") y Total
  en 30 px; tocarlo abre el desglose (`#checkout-breakdown`). Plegado se
  resume en una línea (promociones, descuento, propina) e IVA.
- Orden (actualizado dic 2026): lo que cambia el total va antes del pago —
  E "Cupón o descuento" plegable → D propina → B método → C efectivo
  (cambio en 30 px) —; así el Total ya es el definitivo al capturar lo
  recibido. E "Cupón o descuento" plegable (muestra "N cupones disponibles" o el descuento
  aplicado; se queda abierto mientras haya un código/descuento manual a
  medio capturar) → G botón fijo abajo.
- F (errores, sin conexión, faltantes) vive en la barra fija, encima del
  botón. Los faltantes ya no usan casilla: el botón dice "Cobrar $X de todos
  modos" (color warning) o "No se puede cobrar" según la política.
- Criterio verificado en e2e: venta en efectivo en 2 toques (Exacto,
  Cobrar) con Total y botón a la vista en 1024 × 768.
- Se mantuvo: billetes rápidos que **suman** (el documento proponía que
  reemplazaran el monto) y sin autofoco en "Recibido" (el panel se monta
  oculto junto con el carrito y robaría el foco).

**Barra de la orden (rama `pos-barra-orden`, variante de MF-5):** tipo de
orden, mesa / "¿A nombre de quién?" y cliente salieron de la cabecera de
la cuenta (le quitaban casi la mitad de la altura) a la barra de arriba
del catálogo — `components/pos/order-bar.tsx`:

- Tablet/escritorio (≥ md): fila 1 tipo de orden + botones de caja
  ("En espera", y Retiro/ingreso y Apertura solo con ícono salvo en 2xl);
  fila 2 mesa + buscador de cliente; fila 3, solo con cliente, sus datos
  ("Cliente: X · Quitar · mascotas") y el bloque de domicilio en línea.
- Celular: igual que antes, dentro de la hoja de la cuenta.
- Se monta una sola copia según `useIsTabletUp()` (los campos tienen id
  fijo `#table-number`/`#customer`); el cliente y el domicilio viven en
  `order-customer-store.ts` (zustand, no persistido) para que barra,
  cuenta y cobro compartan el mismo estado.

**Referencia del pedido (rama `pos-referencia-cliente`):** el campo "¿A
nombre de quién?" solo aparece en Mesa (número de mesa) y en Para llevar
sin cliente. Con cliente elegido (y A domicilio siempre lo exige), la
referencia del pedido en espera es su nombre. Si ya hay otro pedido en
espera con esa referencia fuera de Mesa, `openTab` la guarda como
"Nombre (2)", "Nombre (3)"… y la regresa al cliente; una mesa ocupada se
sigue rechazando.

**Resultado del cobro en la columna (dic 2026):** "Venta registrada" y
"Pedido dejado en espera" ya no son popup: `ReceiptPanel`
(`components/pos/receipt-panel.tsx`) es la tercera vista de la columna de
la cuenta (armar → cobrar → resultado), con el encabezado del color de
acento, el cambio a entregar en 36 px y "Imprimir ticket" / "Nueva venta"
(o "Listo"); Esc también la cierra, y tocar un producto del catálogo
también (empieza la siguiente venta; con PIN por venta pendiente, primero
pide quién atiende y no abre el producto). En e2e se busca con
`[data-receipt]` (helper `expectSaleRegistered`).

MF-3 (dic 2026): controles del POS a 44 px (píldoras de categoría,
buscador, efectivo y billetes, extras, Quitar/Mascotas del cliente, cerrar
diálogo) y 48 px las acciones principales ("Dejar en espera", "Cobrar",
"Agregar al carrito"). Medido con Playwright: nada interactivo del POS
queda por debajo de 44 px.

## Gráficas en Reportes → Estadísticas (dic 2026, rama `graficas-reportes`)

`components/reportes/charts.tsx`, hechas a mano (HTML/CSS, sin librería) con
los tokens del tema, así que siguen el acento y el modo oscuro:

- `ColumnChart`: ingresos por día (todos los días del periodo, también los
  de $0; por semana si son más de 62) y por hora (de la primera a la última
  con ventas, la hora pico en el acento y el resto en gris). Tooltip al
  pasar el cursor o con el teclado y "Ver como tabla" con los mismos datos.
- `BarList`: barras horizontales ordenadas con su cifra (productos más
  vendidos por piezas, canal, método de pago, negocio). Columnas de ancho
  fijo para que todas las barras compartan escala.
- `getStatsReport` ganó `paymentMethodSales` (cobrado sin propinas por
  método; un pago dividido cuenta en cada uno). Las tarjetas de arriba usan
  `StatCard`.

## Ajustes de Administración y POS (dic 2026, rama `ajustes-admin-ui`)

- **Indicadores en color de acento**: `components/ui/stat-card.tsx`
  (`StatCard`, fondo `bg-primary`) en el Resumen de Administración y las
  métricas de Ventas; "Exportar CSV" es botón primario.
- **Administración = Resumen + Configuración** en un solo módulo del menú:
  `ADMINISTRACION_SECTIONS` (lib/navigation.ts) con `alsoMatches:
  ["/configuracion"]`; las rutas `/configuracion/*` no cambiaron.
  `ConfiguracionLayout` ahora titula "Administración".
- **Clientes con submenú** (`CLIENTES_SECTIONS`, `ClientesLayout`):
  Clientes, Mascotas (nueva, `/clientes/mascotas`, búsqueda sin acentos por
  nombre/raza/alergia/dueño), Recordatorios, Cumpleaños, Lealtad.
- **Empleados por tipo**: columna Administradores/Gerentes/Baristas/
  Auxiliares/Inactivos (`/empleados?rol=X`).
- **Productos**: Cafetería / Pet Shop van en la columna de categorías
  (`navHeader` de `CategoryDrilldown`) → categoría → subcategoría. Al abrir
  un producto, `VariantsTable` muestra todas sus variantes; precio y
  "activa" se editan ahí (`updateVariantsQuick`), lo demás con "Abrir".
- **PIN por venta como popup** (`SaleIdentifyDialog` +
  `identifyForSale` en actions/session.ts): un PIN equivocado se queda en
  el popup (antes `loginWithPin` llevaba a la página completa de login). El
  encabezado de la cuenta muestra "Atiende: X".
- `SectionLayout` en celular: las secciones van en una fila horizontal
  arriba (la columna dejaba el contenido muy angosto).

## Auditoría de seguridad y procesos (noviembre 2026, rama `auditoria-seguridad`)

Corregido (pruebas en `e2e/auditoria.spec.ts` y `e2e/zz-limite-pin.spec.ts`):

- **Servidor propio (`server.js`, `npm start`)**: la app se sirve directo
  en la red del café, sin proxy, así que `X-Forwarded-For` lo escribía el
  cliente y bastaba cambiarlo para saltarse el límite de intentos de PIN.
  `server.js` lo reemplaza por la IP real del socket (`TRUST_PROXY=1` si
  algún día se pone un proxy enfrente). Histórico (Mac): pm2 debía usar
  `npm start`; en Windows arranca con `node … server.js` (ver `CLAUDE.md`).
- **Pagos**: cada renglón debe ser ≥ 0 (un pago dividido con efectivo
  negativo cuadraba la suma y bajaba el efectivo esperado del corte).
- **Conteo físico**: al aprobar se aplica la diferencia (`increment`), no se
  fija el valor físico (borraba las ventas hechas entre contar y aprobar).
- **Sesión**: `getSessionEmployeeId` exige `isActive` — un empleado
  desactivado ya no opera con la pestaña que tenía abierta.
- **Reactivar empleado** exige PIN nuevo (el PIN solo es único entre activos).
- **Correcciones de cuenta abierta** (`removeTabItem`/
  `updateTabItemQuantity` al bajar): libres los primeros
  `TAB_FREE_CORRECTION_MINUTES` (5, `lib/tab-corrections.ts`); después,
  PIN de **otra persona** con `VENTA_CANCELAR` salvo que quien opera sea
  GERENTE/ADMINISTRADOR. Todo queda en `SaleItemVoid` y se ve en
  `/ventas/[id]`. Migración `20261127200000_sale_item_voids` (también
  agrega `SaleItem.createdAt`).
- **Corte ciego**: el cajero registra el conteo antes de ver el esperado y
  ya no lo edita; `previewShiftClose` solo para el cajero del turno o quien
  tenga `CAJA_CERRAR`. `closeShift` valida el monto.
- Cantidades de venta enteras; `next` 15.5.29 y `sharp` 0.35.5 (avisos de
  seguridad).

Resuelto después (dic 2026, rama `pendientes-auditoria`):

- **Anular ventas**: BARISTA ya no tiene `VENTA_CANCELAR` (migración
  `20261202100000_barista_sin_anular`; GERENTE lo tiene explícito, antes lo
  heredaba). Anular una venta o cuenta, y autorizar correcciones de cuenta
  pasados 5 min, pide el PIN de un gerente o administrador
  (`requireCancelAuthorizer` en `actions/pos.ts`).
- **Clientes en el POS**: el navegador ya no recibe toda la base;
  `searchCustomers` (`actions/customers.ts` → `searchCustomerOptions` en
  `lib/customers.ts`) regresa hasta 20 coincidencias (sin acentos, por
  nombre, teléfono —también solo dígitos— o tarjeta) desde 2 letras, 250 ms
  después de la última tecla. Mientras busca no se ofrece "Crear X" (un
  Enter rápido crearía un duplicado).
- **Respaldo** — histórico, en Windows lo hace `PataDePerro-Respaldo`
  (`~/.coffee-pos-scripts/backup-db.sh`, fuera del repo): bajo
  launchd, macOS deja crear archivos en iCloud Drive pero no listar ni
  borrar; `find`/`rsync` fallaban y el script moría antes de copiar fotos.
  Ahora no purga (cada respaldo ~210 KB) y copia las fotos nuevas con
  `cp -X`, recordando las ya copiadas en `~/.coffee-pos-scripts/icloud-fotos.txt`.
- **Tope de descuento manual**: ya era configurable (Configuración →
  Descuento manual) y el servidor lo valida; solo estaba apagado.
- Billetes rápidos del efectivo: se quedan sumando (decisión del negocio).

Pendiente (infraestructura):

- HTTPS y separar la red del POS de la WiFi de clientes (hoy PIN, password y
  cookie viajan en texto plano dentro de la red del café). La parte pública
  (tarjeta de lealtad) ya va por HTTPS con Cloudflare Tunnel; ver "Dirección
  pública".

## Auditoría QA/UX/A11y y plan de acción (octubre 2026, fases 0–6)

Segunda ronda: auditoría senior (tickets QA-001..030, A11Y-01..09, mejoras D/E)
y su plan de acción, implementados en la rama `claude/cool-maxwell-gud92q`.

**Decisiones de negocio tomadas (D1–D6):**

- **D1 Stock insuficiente**: se advierte y solo se vende con confirmación
  explícita ("Vender de todos modos"); el inventario puede quedar negativo y
  se marca en Inventario/Dashboard (`findShortages`/`allowShortage` en
  `actions/pos.ts`, `lib/stock.ts`).
- **D2 Celular soportado para cobrar**: en `< md` la cuenta es una hoja
  inferior con barra fija "Ver cuenta" y "Confirmar venta" fijo al fondo.
- **D3 Promociones por horario y día**: los horarios pueden cruzar la
  medianoche (la parte de madrugada cuenta como el día anterior).
- **D4 Acceso** (actualizado nov 2026): POS y Caja usan PIN; **todo** lo de
  la sección Administración del menú (Ventas, Clientes, Códigos de descuento,
  Promociones, Reportes, Compras, Productos, Inventario, Empleados,
  Configuración) exige rol ADMINISTRADOR con sesión de email + password —
  `requireAdminPage(next)` en `lib/admin-page.ts` para páginas,
  `requireAdminRole` (lib/permissions.ts) también exige password para quien
  opera, y el login regresa a `?next=`. Lealtad y Recordatorios se movieron
  de Configuración a Clientes (`/clientes/lealtad`, ajustes al pie de
  `/clientes/recordatorios`) e Inventario a `/inventario/ajustes`; las rutas
  viejas redirigen.
- **D5 Recuperar password**: lo restablece otro administrador en Empleados
  (texto en el login). No hay recuperación por email.
- **D6 Compras por presentación**: `Ingredient.purchasePresentationName/Size`
  y `PurchaseOrderItem.presentationName/unitsPerPresentation`; se pide y se
  muestra en la presentación (ej. "2 L") y se recibe al inventario en la
  unidad base (`lib/units.ts`, `toBaseOrderLine` en `actions/purchases.ts`).

**Convenciones nuevas:**

- **E2E**: `npm run build && npm run test:e2e` (Playwright + axe, base
  `nomada_pos_test`, puerto 3100; `PW_CHROMIUM_PATH` si el Chromium no es el
  de Playwright). Cada fase tiene su spec en `e2e/`; `a11y.spec.ts` exige
  cero violaciones axe críticas/serias, un h1 por pantalla y venta solo con
  teclado.
- **Sesión**: `assertSessionEmployee(employeeId)` y `SessionExpiredError`
  (`lib/session.ts`) — una acción con sesión vencida redirige al login con
  `?error=sesion`.
- **Idempotencia**: `Sale.clientRequestId` (único); reintentar un cobro sin
  respuesta no duplica la venta.
- **Carrito persistente** en `sessionStorage` por empleado
  (`cart-store.ts`, `CART_STORAGE_KEY`), se limpia al cambiar de empleado.
- **Búsqueda**: `matchesSearch` (`lib/search.ts`) ignora acentos y
  mayúsculas; úsala en cualquier buscador nuevo.
- **Selectores largos**: `components/ui/combobox.tsx` (ARIA 1.2) en vez de
  `<select>` con muchas opciones.
- **Validación**: `lib/validation.ts` (teléfono MX, email, montos, URLs
  https); emails guardados en minúsculas.
- **UI**: `PageHeader`/`ComprasNav` (`components/layout/page-header.tsx`),
  `Alert` (`components/ui/alert.tsx`), `ConfirmDialog`; `CardTitle` es h2
  por defecto (`as` para cambiarlo); botones-selector con `aria-pressed`;
  títulos de pestaña con `export const metadata = { title }` por página.
- **Duplicados**: `UNIQUE_MESSAGES` en `lib/safe-action.ts` traduce P2002
  por modelo/campo; agrega ahí cualquier `@unique` nuevo.

Migraciones nuevas: `20261006010000_sale_client_request_id`,
`20261006020000_purchase_presentation`, `20261006030000_lowercase_emails`.

## Correcciones del QA de octubre 2026

Un QA completo contra el build de producción (`npm run build && npm start`)
encontró y corrigió lo siguiente. Convenciones nuevas que conviene seguir:

- **Server Actions = `safeAction(...)`** (`lib/safe-action.ts`). Next.js
  oculta en producción el mensaje de cualquier `throw` de un Server Action
  (el usuario veía "An error occurred in the Server Components render…" en
  inglés). Las acciones de `actions/*.ts` se envuelven con `safeAction`, que
  regresa `{ __actionError }`; en el cliente se importan como
  `fooAction` y se envuelven con `withActionErrors` (`lib/action-result.ts`)
  para que `try/catch` + `err.message` sigan funcionando igual. Toda acción
  nueva debe seguir el mismo patrón.
- **Zona horaria**: usar `lib/time.ts` (`formatDateTime`, `zonedDateKey`,
  `zonedStartOfDay`…) en vez de `toLocaleString`/`setHours`/`getHours`.
- **Detalle por id**: `orNotFound(...)` (`lib/not-found.ts`) para dar 404.
- **PIN**: único entre empleados activos (`isPinTaken`) y con límite de 5
  intentos fallidos por IP cada 5 min (`lib/rate-limit.ts`, en memoria).
- **Anular ventas**: `cancelSale` (Caja → Ventas del turno), PIN con
  `VENTA_CANCELAR` + motivo (`Sale.cancelReason`); revierte inventario,
  cupón y sello. Una mesa solo puede tener una cuenta abierta.
- **Extras libres**: se cobran con `Ingredient.extraUnitPrice` (editable en
  Inventario) o, si no tiene, costo ÷ % de food cost objetivo — ya no a costo.
- **`updateCustomer` es parcial**: un campo omitido se conserva.
- Seed demo: Ana es ADMINISTRADOR (antes GERENTE, no podía entrar a
  Administración). Layout responsive (sidebar oculto bajo `xl`), diálogos
  con Esc/foco, tarjetas operables con teclado, resumen con cambio a
  entregar al cobrar, ESLint configurado (`.eslintrc.json`).

## Qué se verificó en esta sesión

No solo se escribió código: se probó de punta a punta contra una base
PostgreSQL real (no simulada).

1. `npm install`, `npx prisma generate`, `npx tsc --noEmit` y
   `npx next build` — todos limpios, sin errores.
2. Se levantó Postgres local, se aplicaron las 4 migraciones existentes
   (`prisma migrate deploy`), se corrieron ambos seeds.
3. Se abrió el navegador (Playwright) contra `npm run dev`, se hizo login
   con el PIN de Luis, se armó una cuenta de **Latte Grande + Shot extra +
   Capuccino Chico** y se cobró.
4. Se verificó directo en la base de datos:
   - `Sale.total = 112.00` — coincide con lo esperado.
   - Los `InventoryMovement` generados descuentan exactamente lo que la
     receta define: café (2 grande + 1 shot extra + 1 capuccino = 4
     `ESPRESSO_SHOT`), leche (390 `ML`), vaso (2 `PIEZA`), y el jarabe de
     vainilla casero (ingrediente **compuesto**) se resolvió recursivamente
     de forma correcta (5 `G` azúcar, 5 `ML` agua, 0.25 `ML` esencia).

Esto confirma que la decisión de arquitectura central (ADR-001: inventario
por ingrediente vía receta, resuelto recursivamente) funciona en código
real, no solo en el diseño.

### Bug encontrado y corregido durante la verificación

`createSale` devolvía el registro `Sale` de Prisma tal cual (con campos
`Decimal`) desde un Server Action hacia un componente cliente
(`CheckoutDialog`). Next.js no puede serializar `Decimal` al cruzar esa
frontera server→client — se veía como error en consola del navegador. Se
corrigió devolviendo un objeto plano con los montos convertidos a `number`.
Si en el futuro se hace que otro Server Action regrese un modelo de Prisma
con campos `Decimal`/`Date` directo a un client component, va a pasar lo
mismo — conviene mapear siempre a un tipo plano antes de regresar.

## Módulo Caja (rama `feature/modulo-caja`)

Construido y verificado end-to-end contra Postgres real (Playwright): apertura
de turno con PIN de un segundo empleado (`openShift` en `actions/shift.ts`),
retiros/ingresos desde un modal en el POS (`actions/cash.ts`), y cierre con
corte (`closeShift`/`previewShiftClose`) que calcula `expectedCash` solo al
momento de cerrar (`openingCash + ventas efectivo - retiros + ingresos`) y
exige motivo si hay diferencia. Pantalla nueva en `/caja`
(`app/caja/page.tsx` + `components/caja/`).

Simplificación deliberada: la confirmación de un segundo empleado (apertura y
cierre) solo exige que sea un empleado activo **distinto** de quien cuenta la
caja — no valida permiso (`CAJA_ABRIR`/`CAJA_CERRAR`/`CAJA_CORTE_AUTORIZAR`
ya existen en el catálogo pero no hay infraestructura de chequeo de permisos
en el código todavía). Eso debería resolverse cuando se construya
Administración con auth real.

Durante la verificación de este módulo se encontró y corrigió un drift
preexistente entre `schema.prisma` y las migraciones (varios campos/tablas de
Fase 2 — Compras — estaban en el schema sin migración aplicada, ej.
`Ingredient.expirationAlertDays`, `PurchaseOrderStatus`, `reorder_points`).
Se generó la migración `20260805002351_fix_ingredient_expiration_alert_drift`
para ponerlos en sync; no había datos en esas tablas, así que no hubo
pérdida de información.

## Módulo Inventario (`/inventario`)

Consulta de stock por ingrediente (agrupado por categoría, con indicador de
"stock bajo" si existe `ReorderPoint`) y ajuste manual (`actions/inventory.ts`
`adjustInventoryStock` — el usuario captura la cantidad real contada, no un
delta; el delta se calcula contra `InventoryStock` y se registra como
`InventoryMovement` tipo `AJUSTE_MANUAL`). Requiere permiso
`INVENTARIO_AJUSTAR` para ajustar y `INVENTARIO_CONSULTAR` para ver la
página (gate a nivel de página, además del chequeo en la acción). Verificado
end-to-end con Playwright contra Postgres real.

Fuera de alcance: alertas de caducidad (`IngredientBatch.expirationDate`) —
no hay lotes con fecha sembrados todavía, se puede agregar cuando haga
falta sin cambios de diseño.

## UI de Recetas (`/recetas`)

Alta completa de un producto vendible (`Product` + `ProductVariant`(s) +
`Recipe` + `RecipeVersion` + `RecipeIngredient`) desde una sola pantalla
(`/recetas/nuevo`), incluyendo alta de ingrediente atómico nuevo inline si
falta en el catálogo (`actions/recipes.ts` `createIngredient`). Crea también
el `BranchProduct` de la sucursal por defecto, así que el producto aparece
de inmediato en `/pos`.

Editar la receta de una variante existente (`/recetas/[variantId]`) **no**
sobreescribe las líneas: desactiva la `RecipeVersion` activa
(`effectiveTo` = ahora) y crea la siguiente, preservando el costeo exacto de
ventas ya hechas contra la versión anterior — es el propósito explícito del
versionado en el schema.

Simplificación deliberada: no se puede crear un ingrediente **compuesto**
nuevo (ej. otro jarabe casero) desde esta pantalla, solo usar los que ya
existen — crearlos sigue siendo vía seed/Prisma Studio.

Verificado end-to-end con Playwright: alta de producto con categoría nueva,
ingrediente nuevo inline, venta en POS del producto recién creado, edición
de receta con verificación en DB de que `versionNumber` avanzó y la versión
anterior quedó `isActive:false`.

Bug encontrado y corregido durante la verificación: al seleccionar un
ingrediente en una línea de receta, la unidad no se sincronizaba con el
`baseUnit` real del ingrediente — quedaba guardada con la unidad default,
lo que habría roto la venta por falta de `UnitConversion`. Ver
`components/recetas/recipe-lines-editor.tsx`.

## Administración (`/administracion`) — auth real + permisos reales

Cierra el último pendiente de Fase 1. Decisiones de producto confirmadas
antes de construirlo (no había proyecto Supabase configurado — sin
credenciales no se podía integrar ni verificar, así que no se adoptó en
esta pasada):

- **Sin Supabase**: hashing propio (`crypto.scrypt`, `lib/password.ts`) y
  sesión firmada/sellada con `iron-session` (`lib/session.ts`) en vez de la
  cookie sin firmar de antes. Migrar a Supabase Auth después no implica
  rehacer el modelo (`Employee`/`Role`/`RolePermission`/
  `EmployeePermissionOverride` ya son independientes del mecanismo de
  login).
- **Login híbrido**: el PIN se mantiene en el POS/Caja para identificar
  rápido quién opera (ahora hasheado, ya no en texto plano). Login fuerte
  (email + password, `authLevel: "password"` en la sesión) solo se exige
  para entrar a **Administración** — editar empleados/roles desde un
  mostrador compartido con un PIN de 4 dígitos no es suficiente evidencia
  de autorización.

Permisos reales activados (`lib/permissions.ts`, matriz ya sembrada en
`prisma/seed.ts`) en los puntos que antes no validaban nada: apertura/cierre
de turno (`CAJA_ABRIR`/`CAJA_CERRAR` sobre quien **confirma**, no quien
cuenta la caja), retiros/ingresos (`CAJA_CHICA_MODIFICAR`), ajuste de
inventario (`INVENTARIO_AJUSTAR`), alta de ingrediente/producto/receta
(`INVENTARIO_CREAR_ITEM`/`PRODUCTO_CREAR`/`RECETA_MODIFICAR`), venta
(`VENTA_REALIZAR`). Todas las Server Actions que reciben `employeeId` del
cliente ahora también validan que coincide con la sesión activa del
servidor antes de proceder — antes se confiaba ciegamente en ese parámetro.

Gestión de empleados (`/administracion`, alta y edición): nombre, email,
PIN, password, rol (asignado a `DEFAULT_BRANCH_ID`, sigue fijo hasta Fase
5), `isCashier`, `isActive`. Fuera de alcance deliberadamente: editar la
matriz `RolePermission` en sí (los 4 roles son una decisión de negocio ya
congelada), UI para `EmployeePermissionOverride` (excepciones por
empleado), reset de password por correo (Administración lo asigna
directo).

Credenciales de demo (`prisma/seed-demo.ts`): Ana (`ana@nomada.cafe` /
`admin1234`) es la única cuenta sembrada con acceso a Administración.

Verificado end-to-end con Playwright contra Postgres real: login por PIN
hasheado, gate de página en `/inventario` por rol, rechazo de acción por
falta de permiso (Recetas), login de Administración (credenciales
incorrectas y correctas), alta de empleado nuevo desde la UI y login
inmediato con su PIN, doble confirmación de cierre de turno rechazada con
un confirmante sin `CAJA_CERRAR` y aceptada con uno que sí lo tiene.

Bug encontrado y corregido durante la verificación: `NewProductForm` y
`EditRecipeForm` (Recetas) usaban `crypto.randomUUID()` dentro del
`useState` inicial para las keys de React — como ese inicializador corre
tanto en SSR como al hidratar en el cliente, generaba un valor distinto
cada vez y rompía la hidratación. Se corrigió usando keys fijos/derivados
de datos reales para el estado inicial, reservando `crypto.randomUUID()`
solo para filas agregadas después vía clic (que nunca corren en SSR). Si
en el futuro se agrega un `useState` inicial con un valor no determinista
(random, `Date.now()`, etc.) en un client component, va a pasar lo mismo.

## Módulo Compras — Proveedores + Órdenes de compra (`/compras`, rama `feature/modulo-compras`)

Primer pedazo de Fase 2, por decisión explícita del usuario de acotar el
alcance: **proveedores + órdenes de compra con recepción**. Transferencias
y conteos físicos se construyeron después, en la rama
`feature/modulo-transferencias-conteos` — ver sección siguiente.

- `/compras/proveedores`: alta/edición de `Supplier` (siempre global,
  `branchId: null` — no hay razón para atarlo a una sucursal con solo una
  sucursal activa) y de qué ingredientes surte a qué costo
  (`IngredientSupplier`, con `isSelected` para marcar el costo "activo" —
  al marcar uno, la acción desmarca los demás del mismo ingrediente en la
  misma transacción).
- `/compras/nueva`: crear una orden (`PurchaseOrder` + `PurchaseOrderItem[]`,
  status inicial `CREADA`). El costo estimado de cada línea se autocompleta
  desde el costo cotizado del proveedor cuando existe.
- `/compras/[id]`: si la orden sigue `CREADA` muestra el formulario de
  recepción; si no, un resumen de solo lectura. **La recepción es de una
  sola vez, no incremental** — el propio schema documenta
  `PROVEIDA_PARCIALMENTE` como terminal ("no se reabre"), así que
  `receivePurchaseOrder` se llama una única vez capturando lo que
  realmente llegó por línea (puede ser menos de lo pedido). Por cada línea
  recibida: crea `IngredientBatch`, incrementa `InventoryStock`, registra
  `InventoryMovement` tipo `COMPRA`, y si el costo real difiere del
  cotizado actualiza `IngredientSupplier.cost` dejando rastro en
  `IngredientCostHistory` (solo al recibir — no al editar el costo cotizado
  a mano, eso es "configurar lista de precios", no una transacción real).

**Unidad de línea bloqueada al `baseUnit` del ingrediente** — mismo
criterio que Recetas/Inventario: no hay ninguna fila en `UnitConversion`
sembrada todavía, así que dejar elegir `purchaseUnit` libremente (ej.
comprar "1 KG" cuando el ingrediente se descuenta en `ESPRESSO_SHOT`)
rompería por falta de conversión. Ordenar en `purchaseUnit` real es un
follow-up una vez que el negocio defina y siembre los factores de
conversión correctos.

**Permisos**: no existe un permiso específico de "proveedores" en el
catálogo — se reutiliza `ORDEN_COMPRA_CREAR` (crear/editar proveedor,
crear orden) y `COMPRA_REGISTRAR` (recibir). Ambos son nivel BARISTA en la
matriz de `prisma/seed.ts`, así que cualquier barista puede operar Compras,
igual que hoy opera el POS.

Fuera de alcance deliberadamente: cancelar una orden
(`PurchaseOrderStatus.CANCELADA` existe pero no tiene UI), quitar un
`IngredientSupplier` ya creado, `ReorderPoint` (puntos de reorden).

Verificado end-to-end con Playwright contra Postgres real: alta de
proveedor con costo cotizado, creación de orden con costo autocompletado,
recepción con una línea completa (costo real distinto al estimado) y otra
parcial → confirmado en DB `PurchaseOrder.status = PROVEIDA_PARCIALMENTE`,
`IngredientBatch`/`InventoryStock`/`InventoryMovement` correctos,
`IngredientCostHistory` generado solo para la línea con costo distinto. Un
empleado AUXILIAR (sin `ORDEN_COMPRA_CREAR`/`COMPRA_REGISTRAR`) no puede
entrar a `/compras` ni `/compras/proveedores`.

## Módulo Transferencias + Conteos físicos (`/compras/transferencias`, `/compras/conteos`, rama `feature/modulo-transferencias-conteos`)

Cierra Fase 2. Rama creada desde `feature/modulo-compras` (no desde
`main`) para tener `/compras` disponible — el PR de Compras (#3) seguía
sin mergear cuando se construyó esto.

**Transferencias** — máquina de estados `ENVIADO -> EN_TRANSITO ->
RECIBIDO` (o `CANCELADO`, solo permitido desde `ENVIADO`). Tal como lo
documenta el comentario del schema, el inventario **sale de origen al
pasar a `EN_TRANSITO`** (no al crear el manifiesto, `createTransferManifest`
solo registra intención) **y se suma a destino solo al pasar a
`RECIBIDO`**. `markTransferInTransit` valida stock suficiente en origen
(throw si no alcanza) y registra `InventoryMovement` tipo
`TRANSFERENCIA_SALIDA`; `receiveTransfer` es de una sola vez (no
incremental, mismo criterio que recibir una orden de compra) y si
`receivedQuantity < quantity` genera **además** un `InventoryMovement` tipo
`MERMA` en destino por la diferencia — exactamente como lo describe el
comentario de `TransferLine` en el schema. No hay doble confirmación por
PIN aquí: a diferencia de Caja o de aprobar un conteo, una transferencia ya
es un flujo de dos actores por naturaleza (quien envía, quien recibe en
otro momento/lugar).

**Conteos físicos** — con doble confirmación, igual que Caja.
`createPhysicalCount` captura todo en una sola sesión (sin estado `ABIERTO`
resumible — mismo criterio que recibir una orden de compra): congela
`theoreticalQty` del `InventoryStock` actual de `DEFAULT_STOCK_LOCATION_ID`
por ingrediente y guarda `physicalQty` capturado, sin tocar inventario
todavía. `approvePhysicalCount` exige el PIN de un **empleado distinto** de
quien hizo el conteo (mismo patrón que `verifyConfirmingEmployee` de
`actions/shift.ts`) con permiso `INVENTARIO_AJUSTAR`; si se aprueba, ajusta
`InventoryStock` al valor físico donde hubo diferencia y registra
`InventoryMovement` tipo `CONTEO_FISICO_AJUSTE`; si se rechaza, no toca
inventario (el conteo se descarta).

**Permisos**: mismo hueco que Compras — no hay un permiso específico en el
catálogo, así que las 6 acciones (crear/marcar en tránsito/recibir/cancelar
transferencia, crear/aprobar conteo) usan `INVENTARIO_AJUSTAR`. Es nivel
GERENTE en la matriz (BARISTA no tiene ningún permiso de inventario hoy),
así que este módulo queda para GERENTE/ADMINISTRADOR, igual que
`/inventario`.

Fuera de alcance deliberadamente: cancelar/revertir una transferencia que
ya salió de origen (`EN_TRANSITO`), conteos parciales por ubicación
distinta a la sucursal (`PhysicalCount` no tiene `stockLocationId` propio
en el schema, se asumió que siempre opera contra
`DEFAULT_STOCK_LOCATION_ID`).

Verificado end-to-end con Playwright contra Postgres real: transferencia
sucursal → bodega central con una línea recibida parcialmente (confirmado
en DB stock decrementado en origen, incrementado en destino solo lo
recibido, `InventoryMovement` `TRANSFERENCIA_SALIDA`/`TRANSFERENCIA_ENTRADA`/`MERMA`
correctos), una segunda transferencia cancelada mientras seguía `ENVIADO`,
un conteo físico aprobado (confirmado `InventoryStock` ajustado +
`CONTEO_FISICO_AJUSTE`) y otro rechazado (confirmado que NO tocó
inventario), y que la aprobación de conteo rechaza tanto si el PIN es del
mismo empleado que contó como si es de alguien sin `INVENTARIO_AJUSTAR`.

## Módulo Reportes (`/reportes`, rama `feature/modulo-reportes`)

Fase 3 completa, alcance pedido explícitamente de una sola vez: utilidad,
costo de receta en el tiempo, inventario, estadísticas. Rama creada desde
`main` (ya con Fase 1 y Fase 2 mergeadas).

**Prerrequisito que no existía**: la base no tenía ningún
`Supplier`/`IngredientSupplier` (se habían limpiado los de prueba de
Compras), así que cualquier costo de receta/utilidad hubiera dado `$0`.
`prisma/seed-demo.ts` ahora siembra un proveedor base
(`Proveedor Central`) con costo cotizado para los 6 ingredientes, para que
los reportes tengan números reales desde el primer momento.

**`RecipeCostHistory` nunca se había escrito** — ninguna acción le metía
filas. Ahora `actions/recipes.ts` (`createProductWithRecipe` y
`updateVariantRecipe`) registra un snapshot vía
`lib/recipe-cost.ts` (`recordRecipeCostSnapshot`) cada vez que se crea una
`RecipeVersion` nueva. No hay backfill de las recetas ya sembradas — el
reporte de recetas siempre muestra el costo **actual** calculado en vivo
(`calculateRecipeVersionCost`, recursivo, mismo patrón que
`resolveRecipeConsumption` de `actions/pos.ts` pero para costo en vez de
consumo), y el historial se construye desde ahora conforme se editen
recetas.

**Fix retroactivo en Compras** (ya mergeado): `costUnit` en
`components/compras/supplier-ingredient-costs-editor.tsx` dejaba elegir
libremente la unidad del costo cotizado. Sin ninguna fila en
`UnitConversion` (sigue en cero), eso hubiera roto el cálculo de costo de
receta para cualquier ingrediente cotizado en una unidad distinta a su
`baseUnit`. Se bloqueó a `baseUnit`, igual que ya estaba bloqueado en
`RecipeIngredient`/`PurchaseOrderItem`.

Los 4 reportes (`lib/reports.ts`), todos gateados nivel GERENTE
(`REPORTE_UTILIDAD_VER`/`REPORTE_INVENTARIO_VER`/`ESTADISTICAS_GESTIONAR`
— BARISTA/AUXILIAR no tienen ninguno):
- **Utilidad** (`/reportes/utilidad`): por rango de fechas, ingresos
  (`Sale.total`), costo (COGS: costo de receta de cada `SaleItem` vía
  `calculateRecipeVersionCost` + costo de `SaleItemModifier` que consumen
  ingrediente propio, ej. "Shot extra"), margen $ y %, tabla por producto.
- **Inventario** (`/reportes/inventario`): valor de stock actual
  (cantidad × costo cotizado) + `InventoryMovement` del periodo agrupados
  por tipo.
- **Recetas** (`/reportes/recetas`): costo actual vs. precio por variante
  activa, con el historial de `RecipeCostHistory` de cada una.
- **Estadísticas** (`/reportes/estadisticas`): productos más vendidos,
  ventas por día, ticket promedio, total de transacciones.

Rango de fechas vía `?from=&to=` en la URL
(`components/reportes/date-range-picker.tsx`, cliente, sin estado propio
más allá de reflejar la URL) — default últimos 30 días
(`resolveDateRange` en `lib/reports.ts`).

**Limitación documentada**: el costo de ventas pasadas en el reporte de
utilidad usa el costo **actual** de los ingredientes aplicado a la
composición histórica exacta de la receta (`SaleItem.recipeVersionId` es
un snapshot inmutable) — no el costo que tenían los ingredientes el día
exacto de esa venta. Eso requeriría cruzar `IngredientCostHistory` por
fecha, follow-up documentado.

Fuera de alcance deliberadamente: costo histórico real por fecha, gráficas
(no hay librería de charts en el proyecto, no se agregó una dependencia
nueva solo para esto), recalcular/re-snapshotear recetas automáticamente
cuando cambia el costo de un ingrediente en Compras (solo se snapshotea al
crear/editar la receta misma), `REPORTE_CONSOLIDADO_VER` (es multi-sucursal,
Fase 5).

Verificado end-to-end con Playwright contra Postgres real: venta con
modificador de costo (Shot extra), edición de una receta (confirmado que
se creó `RecipeCostHistory`), y los 4 reportes revisados — utilidad y
estadísticas coinciden entre sí en ingresos/ticket, inventario refleja el
valor de stock correcto, recetas muestra el historial recién creado. Un
BARISTA no puede entrar a `/reportes` ni a ninguna subruta.

## Módulo Clientes (`/clientes`, rama `feature/modulo-clientes`)

Fase 4 completa, alcance pedido de una vez: clientes, lealtad (sellos y
niveles) y descuentos (código + manual). Es la primera fase que modifica
`actions/pos.ts`/`components/pos/checkout-dialog.tsx` — el flujo de venta
ya verificado varias veces esta sesión — así que la regresión (venta
normal sin cliente ni descuento) se verificó explícitamente primero.

**Sellos y nivel sin campo nuevo en el schema**: `LoyaltyCard.stamps` se
incrementa +1 por venta completada con cliente ligado y se reinicia a 0 al
llegar a 5 (comentario del schema: "reinician cada 5"). Para el nivel,
`LoyaltyTier.minLifetimeStamps` necesita un acumulado histórico que el
schema no guarda en ningún campo — se deriva contando `Sale` completadas
de ese cliente dentro de la misma transacción (ya incluye la venta recién
creada), y se busca el `LoyaltyTier` de mayor `minLifetimeStamps` que
aplique. `LoyaltyTier` no tiene UI de gestión — se siembra en
`prisma/seed-demo.ts` (Regular/Frecuente/VIP), mismo criterio que los
roles: decisión de negocio, no algo que se edite seguido. No hay
fulfillment automático de premio al llegar a 5 sellos — es una señal
visual en la pantalla del cliente, el barista decide cómo lo resuelve (ej.
con un descuento manual).

**Descuento de código vs. manual, mutuamente excluyentes por venta**
(`createSale` en `actions/pos.ts` rechaza si llegan ambos). Fórmula por
`DiscountType`: `PORCENTAJE` → `subtotal * value/100`; `MONTO_FIJO` →
`value`; `PRECIO_FINAL` → el total resultante es exactamente `value`. Se
valida que el descuento no exceda el subtotal. Código
(`DESCUENTO_APLICAR_CODIGO`, nivel BARISTA): se resuelve por texto
(`findDiscountCodeByCode` en `actions/discounts.ts` — el cajero teclea el
código, no conoce el id), valida `isActive`/`expiresAt`. Manual
(`DESCUENTO_MANUAL`, nivel GERENTE): a diferencia de Caja/Conteos, **no**
exige que el autorizante sea un empleado distinto del cajero — solo que el
PIN capturado pertenezca a alguien con el permiso (mismo patrón
`findEmployeeByPin` + `requirePermission` que ya usa `actions/shift.ts`).

**Sin action de "preview" nueva**: a diferencia de `previewShiftClose`
(Caja), la fórmula de descuento es aritmética trivial una vez que se
conoce `type`/`value` — `findDiscountCodeByCode` ya resuelve esos dos
datos desde el servidor, así que `checkout-dialog.tsx` calcula el total
mostrado localmente con una copia de 5 líneas de la misma fórmula
(duplicación deliberada de algo trivial, no de la lógica real de negocio
— el servidor sigue siendo la única fuente de verdad en `createSale`, que
recalcula todo independientemente).

Fuera de alcance deliberadamente: fulfillment automático de premio al
llegar a 5 sellos, UI de gestión de `LoyaltyTier`, editar un código de
descuento más allá de activar/desactivar, combinar código + descuento
manual en la misma venta, notificaciones al cliente.

Verificado end-to-end con Playwright contra Postgres real: **regresión
explícita primero** (venta sin cliente ni descuento sigue funcionando
igual), alta de cliente, 5 ventas ligadas a ese cliente (confirmado
`stamps` en 0 tras la quinta y `tier = Regular`), código de descuento
aplicado (confirmado `discountTotal`/`total` correctos en DB), descuento
manual rechazado con PIN de alguien sin `DESCUENTO_MANUAL` y aceptado con
alguien que sí lo tiene (confirmado `ManualDiscount.authorizedById`
correcto), y que un BARISTA no puede entrar a `/clientes/descuentos`.

## Módulo Cambios Punto de Venta (rama `cambios-punto-venta`)

No es una fase del roadmap original — es un rediseño/ajuste del POS pedido
por el usuario vía un PDF con 7 cambios y mockups (`Cambios Nomada.pdf`),
después de cerrar Fase 4. Mezcla rediseño visual puro con cambios reales de
lógica de negocio que sí tocan `actions/pos.ts` (el flujo de venta, ya
verificado varias veces esta sesión), así que se corrió una regresión
explícita (venta normal sin extras/notas/sustitución/temperatura) antes de
dar el trabajo por cerrado. Tres decisiones ambiguas se acotaron con el
usuario antes de planear — ver el plan de la sesión para el detalle
completo de la discusión:

- **Imágenes de producto por URL externa**, no upload real (no hay storage
  configurado). `Product.imageUrl String?` (migración nueva) + input de
  texto en Recetas (`new-product-form.tsx`/`edit-recipe-form.tsx`).
  `CatalogBrowser` muestra la imagen si existe, si no un ícono placeholder.
- **Frío/Caliente sí afecta receta/costo** (decisión explícita del
  usuario, no la opción cosmética que se había recomendado) — no hay UI de
  gestión de `VariantModifierGroup`/`ModifierOption` (sigue seed-only) y
  una receta de verdad distinta (hielo, menos leche) no cabe en un
  modificador de un solo ingrediente. Se modela como **otro eje de
  `ProductVariant`**, sin ningún cambio de schema: convención de nombre
  `"{Tamaño} {Temperatura}"` (ej. "Chico Frío") que `parseVariantName()`
  (`lib/catalog.ts`) detecta por sufijo. Si un producto usa la convención
  (Latte), `ProductDialog` muestra dos filas de selección (Tamaño +
  Temperatura) y resuelve la variante exacta cruzando ambas; si no la usa
  (Capuccino, a propósito dejado sin cambiar), se comporta exactamente
  igual que antes — cero regresión para el catálogo existente. Si la
  combinación elegida no tiene variante real (grid incompleto), `variant`
  resuelve a `null` en vez de caer en una variante arbitraria — el botón
  "Agregar al carrito" se deshabilita y se muestra "Esta combinación no
  está disponible" (`components/pos/product-dialog.tsx`).
- **Precio de extras libres calculado en vivo**, no un campo manual: al
  agregar cualquier ingrediente activo desde "Agregar otro ingrediente" en
  `ProductDialog`, el precio mostrado es solo vista previa — `createSale`
  recibe `{ingredientId, quantity}` (nunca un precio) y calcula
  `priceDelta = quantity × costo cotizado (IngredientSupplier.cost,
  isSelected)` él mismo, para que un precio manipulado desde el cliente no
  pueda llegar a cobrarse. `Ingredient.extraUnitPrice` del schema queda sin
  usar deliberadamente (se habría desincronizado del costo real cotizado
  en Compras).

**Bug real corregido**: sustitución de ingrediente
(`ModifierOption.isSubstitution=true`, ej. "Tipo de leche") antes solo
**sumaba** el sustituto sin restar el ingrediente base de la receta —
descontaba ambos. Se corrigió en `resolveRecipeConsumption`
(`actions/pos.ts`): si algún modificador seleccionado es sustitución, se
omiten las líneas de receta cuyo ingrediente comparte `category` con el
del modificador (para leche, `category = LECHE`) antes de sumar el
consumo del sustituto. Es una heurística por categoría, no un vínculo
explícito línea-por-línea (el schema no lo modela así) — válida hoy porque
ninguna receta tiene más de una línea por categoría sustituible.

Punto 4 (notas): `SaleItem.notes String?` (misma migración que
`imageUrl`), textarea opcional en `ProductDialog`, se muestra en
`CartPanel` y viaja hasta `createSale`.

Punto 7 (búsqueda de cliente): el `<select>` de cliente en
`checkout-dialog.tsx` se reemplazó por un input de texto con lista
filtrada en vivo sobre los clientes ya recibidos como prop (sin query
nueva al servidor — dataset chico).

`prisma/seed-demo.ts` ganó: 3 ingredientes nuevos (Leche deslactosada,
Leche de avena, Hielo, con stock y costo cotizado), dos variantes frías de
Latte ("Chico Frío"/"Grande Frío" con receta real de hielo), y el grupo
"Tipo de leche" (sustitución, +$8/+$12) en todas las variantes con leche
base (Latte y Capuccino, chico y grande).

Verificado end-to-end con Playwright contra Postgres real: venta de Latte
Chico Frío con sustitución a leche de avena + extra libre de esencia de
vainilla + nota → confirmado en DB que se usó `recipe-latte-chico-frio-v1`,
que se descontó **Leche de avena** y no Leche entera, que el
`SaleItemIngredientAdjustment` (`AGREGAR_EXTRA`) quedó con `priceDelta`
calculado desde el costo cotizado (no inventado), y que la nota se guardó
en `SaleItem.notes`. Regresión explícita: venta de Capuccino Chico (sin la
convención de temperatura) sigue funcionando idéntico a antes, sin mostrar
selector de Temperatura. Búsqueda de cliente por texto confirmada
visualmente. Todos los datos de la verificación se limpiaron de la base
(ventas, movimientos de inventario, stock restaurado) al terminar.

Fuera de alcance deliberadamente: UI de gestión de
`VariantModifierGroup`/`ModifierOption` (sigue seed-only), upload real de
imágenes, sustitución por vínculo explícito línea-de-receta↔modificador
(la heurística por categoría basta hoy).

## Reskin visual del POS (rama `pos-reskin-purrcoffee`)

El usuario compartió un mockup de referencia (app "Purr'Coffee") y pidió que
`/pos` se vea similar. Se acotó el alcance con 3 preguntas antes de tocar
código, porque el mockup contradice o agrega cosas respecto a "Cambios
Punto de Venta" (fase anterior):

- **Categorías siguen en menú vertical** (decisión explícita de la fase
  anterior) — solo cambió el estilo visual de los botones, no volvió a
  horizontal.
- **Nueva interacción de tarjeta**: cada tarjeta de `CatalogBrowser` ahora
  resuelve tamaño/temperatura y cantidad inline, con un botón **"Agregar"**
  que va directo al carrito sin abrir ningún diálogo (sin
  modificadores/extras/notas). El diálogo existente (`ProductDialog`) se
  conserva intacto en su lógica, accesible vía un botón **"Personalizar"**
  — sigue siendo el único lugar para elegir tipo de leche, extras libres o
  escribir una nota. La lógica de resolución de variante (antes duplicada
  en el diálogo) se extrajo a `resolveProductVariant()` en `lib/catalog.ts`
  — la usan ambos componentes, así que el fix de la fase anterior (una
  combinación tamaño×temperatura inexistente da `null`, nunca cae en
  `variants[0]`) vive en un solo lugar.
- **Tipo de orden real** (En sucursal / Para llevar / A domicilio): a
  diferencia del resto del reskin, esto sí es una función de negocio
  nueva. `Sale.orderType SaleOrderType` (migración aditiva, default
  `PARA_LLEVAR`) se selecciona con tabs en `CartPanel` y viaja hasta
  `createSale` sin afectar inventario ni costo.
- **Buscador de producto** dentro de la categoría activa (client-side,
  sobre el catálogo ya cargado — sin query nueva al servidor).
- El botón "Filter" del mockup se descartó (no hay ningún atributo de
  producto que filtrar hoy).

**Acento naranja acotado a `components/pos/*`**: se definieron
`posAccentClass`/`posAccentBorderClass` en `lib/utils.ts` y se aplicaron
vía `className` sobre el `Button` compartido — deliberadamente **no** se
tocó la variable global `--primary` de `app/globals.css`, así que el resto
de la app (Compras, Reportes, Administración, el sidebar "Nomada Café")
conserva el tema café/marrón de siempre.

`CartLine`/`AddLineInput` (`cart-store.ts`) ganaron `imageUrl` (miniatura
en el carrito, mismo patrón que las tarjetas del catálogo) y `quantity`
opcional en `addLine` (para que el stepper de la tarjeta pueda agregar más
de 1 de una vez, sumando a una línea existente con la misma firma en vez
de +1 fijo).

Verificado end-to-end con Playwright contra Postgres real: agregar rápido
un Capuccino Chico sin abrir diálogo (confirmado en DB mismo
`recipeVersionId`/consumo que el flujo con diálogo), "Personalizar" en
Latte sigue funcionando idéntico a la fase anterior (Frío + sustitución de
leche + extra + nota, confirmado en DB), y `Sale.orderType` persistido
correctamente al elegir "A domicilio". Captura visual del catálogo
comparada contra el mockup. Datos de prueba limpiados de la base al
terminar (solo la venta y movimientos creados en esta verificación — no se
tocaron ventas de sesiones anteriores).

Fuera de alcance deliberadamente: descripciones de producto en la tarjeta
(no existe `Product.description` en el schema), botón "Filter" del
mockup, foto de perfil del empleado en la barra superior (no hay avatar en
`Employee`).

## Menú real de LAPSO (`prisma/seed-lapso.ts`)

El usuario compartió fotos del menú físico de LAPSO (cafetería real, Ciudad
Guzmán) y pidió sembrar sus ~90 productos para trabajar sobre un catálogo
real en vez del demo (Latte/Capuccino/Mocha de `prisma/seed-demo.ts` y
datos manuales de sesiones anteriores). Se acotó el alcance con 3
preguntas antes de escribir el script, porque construir recetas reales
para ~90 productos sin cantidades de ingredientes reales habría inventado
datos de costo falsos:

- **Costeo real solo con 3 ingredientes dados por el usuario**: Leche
  $30/L, Café $300/kg, Esencia $120/L. `ESPRESSO_SHOT` = 18 g (ya
  documentado en el enum `UnitOfMeasure` del schema) → café sale a
  $5.40/shot. Con eso se construyó una receta aproximada (mismas fórmulas
  por familia de bebida, no una por producto — café+leche para
  Capuccino/Latte, leche+esencia para Chocolates/Chai/Malteada/Smoothie,
  agua+esencia para Soda Italiana) para las categorías que sí tienen base
  de café/leche/esencia. Los productos sin esa base (Té, Tisanas,
  Bocadillos, Postres, Souvenirs, Tarjeta de regalo, Café en grano) se
  sembraron **sin receta** — se venden con su precio real pero no
  descuentan inventario ni tienen costo en Reportes hasta que se defina
  una receta real. Ningún ingrediente/costo se inventó sin base: donde no
  hubo dato, no se modeló receta.
- **El catálogo de demo se "reemplaza" desactivando, no borrando**:
  `Sale.recipeVersionId`/`productVariantId` son `ON DELETE SET NULL`, pero
  `SaleItemModifier.modifierOptionId` es `ON DELETE RESTRICT` — un borrado
  real del catálogo viejo con ventas históricas reales (ya las había, de
  sesiones anteriores) podía fallar por FK o forzar a borrar ventas de
  verdad. En vez de eso, el script hace
  `Product.updateMany({ data: { isActive: false } })` al inicio (afecta a
  **todos** los productos existentes, no solo los de seed-demo) y luego
  crea el menú real con `isActive: true` — reversible, no toca ninguna
  fila de venta. `getCatalog` (`lib/catalog.ts`) ya filtra por
  `isActive`, así que el efecto en el POS es idéntico a haber borrado el
  catálogo viejo.
- **Todo el menú, no solo bebidas**: Bocadillos, Postres (Galletas/
  Pasteles/Pies y Tartas/Macarons, como categorías separadas igual que en
  el menú impreso), Souvenirs, Tarjeta de regalo y Café en grano se
  sembraron como `ProductType.REVENTA_DIRECTA` (ya existía en el schema
  para exactamente este caso: precio único, sin pasar por el modelo de
  receta/inventario por ingrediente).

Decisiones de modelado sin schema nuevo, reusando infraestructura ya
construida en fases anteriores:
- **Sabor sin costo como grupo de modificador obligatorio**: Chai/Dirty
  Chai (Tradicional/Té Verde/Manzana), Malteada (Chocolate/Vainilla/
  Fresa) y Soda Italiana (11 sabores) tienen el mismo precio sin importar
  el sabor elegido, así que se modelaron como **un solo producto** con un
  `VariantModifierGroup` `isRequired: true` (en vez de 6/1/1 productos
  separados) — el sabor no afecta receta/costo, solo es una anotación en
  la venta. Esta es la primera vez que se siembra un grupo `isRequired`,
  lo que expuso un bug real en `ProductCard` (ver abajo).
- **"Extras" del menú (Aderezo, Crema batida, Salsa, Extracción, Vaso de
  leche, Leche de almendras/coco, etc.) vía el mecanismo de extras libres**
  ya construido en "Cambios Punto de Venta" (`SaleItemIngredientAdjustment`
  `AGREGAR_EXTRA`, precio = costo cotizado × cantidad): cada extra del
  menú se sembró como su propio `Ingredient` (`baseUnit: PIEZA`) con
  `IngredientSupplier.cost` fijado **igual al precio de venta del extra**,
  no a un costo mayorista real — simplificación explícita, porque el
  sistema no modela un margen aparte para extras libres (ver comentario
  en `actions/pos.ts`). Al agregar 1 pieza desde "Agregar otro
  ingrediente" en el POS, cobra exactamente el precio del menú.
- **"Tipos de leche" (sin costo adicional) quedó fuera de alcance**: no se
  construyó un `VariantModifierGroup` de sustitución de leche para los
  ~40 productos con leche del menú real — hubiera significado replicar el
  grupo "Tipo de leche" (ya usado para Latte/Capuccino en seed-demo) en
  decenas de variantes, y como en el menú real es gratis (no cambia
  precio ni justifica el esfuerzo de UI todavía), se dejó pendiente.

**Bug real encontrado y corregido durante la verificación**: `ProductCard`
(tarjeta de catálogo, del reskin anterior) nunca validaba si la variante
tenía un grupo de modificador `isRequired` — el botón "Agregar" (que no
tiene UI para elegir modificadores) dejaba agregar Chai/Malteada/Soda
Italiana al carrito **sin sabor elegido**. No se había detectado antes
porque ningún dato sembrado hasta ahora tenía un grupo obligatorio. Se
corrigió: si la variante resuelta tiene algún grupo `isRequired`,
"Agregar" se deshabilita y se muestra "Elige opciones en 'Personalizar'."
— mismo criterio que ya usa `ProductDialog` para su propio botón.

Verificado end-to-end con Playwright contra Postgres real: catálogo
completo visible por categoría (19 categorías, 68 productos activos),
receta de Latte Caliente confirmada en DB (café+leche+vaso escalados por
tamaño), grupo de sabor obligatorio de Chai (bloquea "Agregar" hasta
personalizar, sabor "Manzana" guardado en `SaleItemModifier`), y un
Bagel (REVENTA_DIRECTA) vendido sin generar ningún `InventoryMovement`.
Datos de la verificación limpiados de la base al terminar.

Para correr el seed: `npm run prisma:seed-lapso` (requiere
`npm run prisma:seed` primero; no requiere `prisma:seed-demo`, ambos son
compatibles entre sí si se corren en cualquier orden — comparten los
mismos IDs de ingrediente base).

Fuera de alcance deliberadamente: receta real para Té/Tisanas/Bocadillos/
Postres (no hay costo de insumo dado), ingredientes de sabor distintos por
variante (se usa una sola "Esencia de sabor" genérica para todos los
sabores) — la sustitución de tipo de leche sí se agregó después, ver
siguiente sección.

## Mejoras avanzadas de POS (rama `pos-mejoras-avanzadas`)

El usuario compartió un PDF con 13 cambios sobre capturas reales del
sistema (no un mockup externo) tras probar el menú de LAPSO. Se acotaron 4
decisiones antes de planear: diseñar ahora el árbol completo de
subcategorías (no solo la capacidad), usar costos estimados para las
leches alternativas (no había precio real dado), asumir un lector físico
tipo teclado para el código de tarjeta de lealtad (no cámara), y revertir
la tarjeta de catálogo a imagen+nombre+precio simple (clic abre el
diálogo) en vez del "agregar rápido" del Reskin anterior.

**Schema** (migración `pos_mejoras_avanzadas`, aditiva): `ProductCategory`
gana auto-relación `parentId`/`parent`/`children` (árbol de 2 niveles);
`Sale.tableNumber`; `Customer.address`; `LoyaltyCard.code`
(`@unique @default(cuid())` — solo las tarjetas nuevas lo tienen, las
existentes quedan en `null`, sin backfill); `SalePayment.note`.

**Árbol de categorías**: las 19 categorías del menú de LAPSO se
reorganizaron bajo 7 categorías padre (Café y Espresso, Chocolates y Tés,
Bebidas Frías, Bocadillos —dividido en Bagels/Otros Bocadillos—, Postres,
Souvenirs y Tarjetas, más "Café en grano" que se queda sin hijas).
`components/pos/catalog-browser.tsx` renderiza un acordeón de 2 niveles;
`lib/catalog.ts` (`getCatalog`) manda `parentId`/`parentName`
denormalizado por categoría.

**Búsqueda global**: con texto en el buscador, el grid ignora la
categoría activa y filtra sobre todo el catálogo (aplanado); sin texto,
vuelve al filtrado por categoría/subcategoría de siempre.

**Frío/Caliente como opción real** (no productos duplicados): se
consolidaron Americano/Americano Frío, Latte Caliente/Frío, Chocolate
Frío/Tradicional y Tisana Caliente/Fría en un solo producto cada uno,
usando el eje de variante `"{Tamaño} {Temperatura}"` ya construido en
"Cambios Punto de Venta". **Té** vivía como grupo de modificador
"Temperatura" sin costo — un bug real, porque el menú real cobra distinto
por Frío ($39/43/47) que por Caliente ($37/41/45) y el modificador no
podía representarlo; se reconstruyó con el mismo eje de variante,
corrigiendo el precio. Chai/Dirty Chai necesitaban un 3er estado
("Frappé") — se extendió `VariantTemperature` en `lib/catalog.ts` a
`"CALIENTE" | "FRIO" | "FRAPPE"` (solo lógica de aplicación, no hay enum
de DB de por medio). Al reemplazar el conjunto de variantes de un
producto que ya existía (Té, Americano), `seedProduct()` en
`prisma/seed-lapso.ts` ahora desactiva las variantes viejas que ya no
están en la receta actual — si no, hubieran quedado dos veces en el POS
(bug real encontrado y corregido durante la verificación).

**Tipo de leche con costo real**: se agregaron 4 ingredientes (Light,
Deslactosada, Deslactosada Light, Soya) con costo **estimado** por litro
(documentado en `prisma/seed-lapso.ts`, ajustable en
`/compras/proveedores`). Los 18 productos con leche en su receta ganaron
un grupo "Tipo de leche" por variante (Entera sin costo + las 4
alternativas como sustitución real con `priceDelta` = diferencia de costo
× la misma cantidad de ml que ya usa esa variante).

**Extras del diálogo**: el selector de "Agregar otro ingrediente" pasó de
`<select>` a un input de búsqueda con lista filtrada (mismo patrón que la
búsqueda de cliente), y ahora muestra la unidad del ingrediente
seleccionado junto al campo de cantidad.

**Carrito y checkout**: la pestaña `CONSUMO_LOCAL` ahora dice "Mesa" (el
valor del enum no cambió) y al seleccionarla aparece un campo de número de
mesa (`cart-store.ts` → `tableNumber`). El buscador de cliente en
`checkout-dialog.tsx` ahora también compara contra `LoyaltyCard.code`, y
cuando no encuentra resultados ofrece "+ Crear cliente nuevo" inline
(reusa `createCustomer`, ya en el permiso base de BARISTA vía
`CLIENTE_CONFIGURAR`) — con domicilio si `orderType = DOMICILIO`. Con
domicilio y cliente seleccionado se muestra el teléfono (solo lectura) y
el domicilio (editable, se guarda de vuelta al cliente con
`updateCustomer` si cambió). Pago por transferencia gana un campo de nota
opcional (banco/referencia).

Verificado end-to-end con Playwright contra Postgres real: nav de 2
niveles (expandir "Café y Espresso" → Latte), búsqueda global trayendo
resultados de otra categoría, Latte Frío + tipo de leche Deslactosada con
`priceDelta` recalculado para la nueva cantidad de ml del tamaño/temperatura
elegidos, Cortado (Sencillo/Doble, sin eje de temperatura) también con
tipo de leche, Mesa con número capturado, cliente nuevo creado inline
durante una venta A domicilio con domicilio guardado en `Customer.address`,
búsqueda de cliente por código de tarjeta de lealtad, y pago por
transferencia con nota — todo confirmado en DB. Datos de prueba (incluido
el cliente de prueba) limpiados de la base al terminar; no se tocaron las
ventas reales que el usuario ya había hecho probando el sistema antes de
dar este feedback.

Fuera de alcance deliberadamente: escaneo de QR por cámara (se asume
lector físico tipo teclado), backfill de `code` en tarjetas de lealtad ya
existentes, UI de administración para reorganizar categorías/subcategorías
manualmente (el árbol se siembra fijo en `seed-lapso.ts`), pagos divididos
con nota individual por pago.

## Módulo Productos (antes Recetas, rama `modulo-productos`)

El usuario compartió un PDF con 9 cambios para la pantalla de Recetas,
pidiendo explícitamente reencuadrarla como una pantalla de **Productos**
general (para dar de alta merch/souvenirs/tarjetas de regalo desde ahí,
no solo bebidas con receta) y exponer en la UI varias capacidades que
antes solo existían sembradas a mano en `prisma/seed-lapso.ts`. Se
acotaron 4 decisiones antes de planear: renombrar a "Productos" en
URL/nav/componentes, mover la temperatura de un truco de parseo de
nombre a una columna real de la base de datos, resolver el vaso a
descontar automáticamente por tamaño (oz) en vez de una línea de receta
manual, y construir los 9 puntos en una sola pasada.

**`app/recetas/**` → `app/productos/**`**, **`components/recetas/**` →
`components/productos/**`**, nav (`components/layout/sidebar.tsx`)
renombrada. La ruta de editar variante quedó en
`app/productos/variantes/[variantId]/` (no `app/productos/[variantId]/`)
porque Next.js no permite dos segmentos dinámicos con nombre distinto
(`[variantId]` vs `[productId]`) como hermanos al mismo nivel — el nuevo
`app/productos/[productId]/variantes/nueva/` obligó a anidar el primero
bajo un segmento estático.

**Temperatura como campo real**: se reemplazó `parseVariantName()` (un
parser de sufijo en `ProductVariant.name`, construido en "Mejoras
avanzadas de POS") por una columna real `ProductVariant.temperature
VariantTemperature?` (nuevo enum de Prisma `CALIENTE|FRIO|FRAPPE`).
Migración 100% compatible con el POS ya construido: `sizeLabel` ya era
efectivamente `variant.name` en todos los casos, así que
`resolveProductVariant`/`ProductDialog` no cambiaron ni de firma ni de
comportamiento — solo cambió de dónde sale el valor.

**Vaso automático por tamaño** (antes: línea de receta manual en cada
receta): `ProductVariant.sizeOz Decimal?` + `Ingredient.cupCapacityOz
Decimal?`. En `createSale` (`actions/pos.ts`), antes del loop de items se
cargan los ingredientes-vaso activos ordenados por capacidad ascendente;
por cada item con `variant.sizeOz`, se busca el vaso más chico cuya
`cupCapacityOz >= sizeOz` y se descuenta 1 por unidad vendida. Si no hay
ningún vaso con capacidad suficiente, la venta falla con un error
explícito (nunca vende sin saber qué vaso descontar). `prisma/seed-lapso.ts`
se reescribió para registrar 4 vasos (3oz/8oz/12oz/16oz, costo estimado)
y quitar la línea de vaso manual de todas las recetas.

**Merch/souvenirs/tarjetas desde la misma pantalla**: `Product.type`
(`RECETA`/`REVENTA_DIRECTA`) ahora se elige en "Nuevo producto"; con
`REVENTA_DIRECTA` cada variante pide `size`/`color`/`note` (3 campos
opcionales, sin receta) en vez de líneas de receta. Nueva acción
`addVariantToProduct` (+ pantalla `/productos/[productId]/variantes/nueva`)
permite agregar una variante a un producto ya existente sin recrearlo.

**Secciones "Tipo de leche" y "Extras"** expuestas por primera vez en la
UI (antes solo las creaba `seed-lapso.ts` a mano): nuevo componente
`components/productos/modifier-options-editor.tsx` (filas
ingrediente+cantidad+precio) usado dos veces por `VariantFields`. Al
guardar, `actions/recipes.ts` (`applyModifierGroups`) crea/actualiza
`VariantModifierGroup`+`ModifierOption` — "Tipo de leche" con
`allowMultiple:false` y una opción "base" auto-generada (detecta la línea
LECHE de la receta recién guardada, sin que el admin la capture a mano);
"Extras" con `allowMultiple:true`, todas las filas como adiciones puras.
**Nunca borra** opciones existentes (upsert por id determinístico
`${groupId}-base` / `${groupId}-${ingredientId}`) — `ModifierOption` no
tiene borrado suave y `SaleItemModifier.modifierOptionId` es
`ON DELETE RESTRICT`; quitar una fila del formulario no la borra de la
base, queda huérfana hasta limpiarla a mano en Prisma Studio.

**Bug real encontrado y corregido durante la verificación** (el más
importante de esta fase): el esquema de ids con el que `seed-lapso.ts`
ya venía creando `ModifierOption` para "Tipo de leche" (base = `${groupId}-entera`,
alternativas = `${groupId}-${slug(nombreCorto)}`, ej. `-deslactosada`,
`-soya`) **no coincidía** con el esquema que usa la acción nueva
(`${groupId}-base` / `${groupId}-${ingredientId}`). Como el upsert
resuelve por id, la primera vez que alguien editara y guardara una
variante ya sembrada (ej. Chocolate, Latte, Chai — prácticamente todo el
menú activo), en vez de actualizar las opciones existentes creaba
**opciones duplicadas** (ej. "Soya" del seed + "Leche Soya" de la UI,
ambas seleccionables por separado en el POS). Se corrigió: (1)
`prisma/seed-lapso.ts` ahora usa el mismo esquema de ids que
`actions/recipes.ts` (`${groupId}-base` / `${groupId}-${milk.id}`); (2)
migración de datos en caliente (SQL, dentro de una transacción) que
renombró las **322 filas** de `ModifierOption` ya existentes al nuevo
esquema — seguro porque `sale_item_modifiers_modifierOptionId_fkey` tiene
`ON UPDATE CASCADE` (confirmado antes de correrla: las 3 referencias
reales de ventas ya hechas se actualizaron solas al nuevo id, sin perder
la relación). Verificado que re-sembrar (`npm run prisma:seed-lapso`) ya
no vuelve a duplicar nada.

**Otro efecto secundario confirmado (no introducido en esta fase, ya
existía)**: `seed-lapso.ts` empieza con `Product.updateMany({ isActive:
false })` — desactiva **todos** los productos, incluidos los creados a
mano desde `/productos` (ej. el producto de prueba "Playera LAPSO"
quedó inactivo tras re-sembrar durante esta verificación, hubo que
reactivarlo). Si el negocio empieza a dar de alta merch real desde esta
pantalla, correr `prisma:seed-lapso` después los va a desactivar —
documentado aquí para que no sorprenda.

Verificado end-to-end con Playwright contra Postgres real: `/productos`
agrupado por categoría padre; alta de "Playera LAPSO" (REVENTA_DIRECTA)
con talla/color/nota; "+ Agregar variante" en un producto existente
(Mocha) con checkbox de temperatura, tamaño en oz, una línea de receta,
una alternativa de leche y un extra — confirmado en DB que se crearon
`VariantModifierGroup`/`ModifierOption` correctos (incluida la opción
base auto-generada); edición de una variante ya sembrada (Chocolate
Grande Caliente) agregando una opción nueva a Extras, confirmando que
actualiza en el lugar correcto tras la corrección del esquema de ids;
venta completa en `/pos` de Chocolate Grande Caliente con sustitución a
leche de Soya y extra de esencia de vainilla — confirmado en
`inventory_movements` que se descontó el vaso de 16oz correcto (por
`sizeOz`), la leche de soya (no la leche entera de la receta base) y el
extra, y que el total cobrado incluyó ambos `priceDelta`. Venta e
inventario de prueba limpiados; el producto "Playera LAPSO", la variante
"Grande" agregada a Mocha y la opción "Esencia de vainilla" agregada a
Extras de Chocolate se dejaron tal cual por decisión explícita del
usuario (no son datos de prueba descartables, son ejemplo funcional de
las nuevas capacidades).

Fuera de alcance deliberadamente: borrar `ModifierOption`/
`VariantModifierGroup` desde la UI (ver nota de arriba sobre por qué),
campo `cupCapacityOz` en el diálogo "+ Nuevo ingrediente" (se sigue
registrando vía seed o Prisma Studio), costo real de los vasos por
tamaño (estimado, igual que las leches alternativas), combos
multi-producto.

## Productos + POS 2 (rama `productos-pos-mejoras-2`)

Segunda tanda de cambios sobre `/productos` (recién cerrado arriba) y
`/pos`, pedidos en la misma conversación: navegación tipo tarjetas con
categoría→subcategoría→contenido en ambas pantallas (antes acordeón en
la barra lateral), costo de receta en vivo + precio sugerido
configurable, íconos de categoría, y — el cambio más grande — cuentas
abiertas de Mesa. Se acotaron con el usuario: patrón de navegación
**unificado** entre `/pos` y `/productos` (mismo componente
compartido), cuentas abiertas **incluidas ahora** (no pospuestas pese a
ser lo más grande), medidas estándar de captura (pump/splash)
**estimadas** (mismo criterio que costos de leche/vasos en fases
anteriores), e íconos de categoría con **selector real** en vez de
mapeo automático por palabra clave (primera UI para editar categorías
ya existentes).

**Navegación compartida** — nuevo `components/catalog/category-drilldown.tsx`:
categorías de nivel 1 como píldoras con ícono en una barra angosta;
clic en una con subcategorías muestra tarjetas de subcategoría en el
área principal (clic en una sin hijas salta directo al contenido); un
botón "← Atrás" regresa un nivel. `components/pos/catalog-browser.tsx`
se reescribió sobre este componente (el buscador global existente no
cambió de comportamiento). `ProductCategory.icon` (nombre de ícono
Lucide, validado contra una lista curada en
`components/productos/category-icon-picker.tsx`) se elige al crear una
categoría nueva (dentro de "Nuevo producto") o al editar una ya
existente (lápiz en la píldora, solo dentro de `/productos` — nueva
acción `updateProductCategory`).

**`/productos` como vista única** (ya lo era desde el "Módulo
Productos" anterior): se cambió el acordeón lateral original por
`CategoryDrilldown`; al abrir un producto, el panel izquierdo pasa a
sus variantes (`VariantNav`, sin cambios de diseño) y el detalle de la
variante se sigue cargando on-demand vía `fetchVariantRecipeDetail`.
**Bug real encontrado durante el build** (no en verificación, se vio
antes de probarlo): la primera versión anidó `CategoryDrilldown`
completo dentro de la columna angosta de 192px reservada para
`VariantNav`, aplastando su propio grid de tarjetas — se corrigió
haciendo que el layout sea condicional por `mainView` (`CategoryDrilldown`
ocupa el ancho completo mientras se navega; el split
`VariantNav` + panel solo aparece con un producto abierto).

**Costo de receta en vivo + precio sugerido**: `getIngredientPickerOptions()`
(`lib/recipes.ts`) ahora incluye el costo cotizado actual
(`IngredientSupplier.isSelected`) por ingrediente y el costo calculado
de cada receta compuesta (`calculateRecipeVersionCost`, una sola
`$transaction` para todas). `components/productos/recipe-cost.ts`
calcula el costo de las líneas en el cliente con el mismo criterio (sin
conversión de unidad — limitación heredada). `VariantFields` muestra
"Costo de ingredientes" + "Precio sugerido (food cost N%)" con un botón
"Usar precio sugerido" que llena el campo de precio sin guardar solo
— el precio lo sigue poniendo la persona. El % objetivo
(`Branch.targetFoodCostPercent`, default 30) es ajustable desde una
nueva card "Configuración" en `/administracion`, gated por el permiso
`CONFIGURACION_SISTEMA_GESTIONAR` (ya declarado en el schema desde
hace varias fases, exclusivo de ADMINISTRADOR, sin ningún uso real
hasta ahora).

**Defaults y medidas estándar en el POS**: la opción "Entera" del grupo
"Tipo de leche" ahora viene preseleccionada al abrir un producto con
leche (se identifica por nombre de grupo + `isSubstitution:false`, no
solo por la bandera — "Extras" también usa `isSubstitution:false` en
todas sus opciones y no debía auto-seleccionarse). Nuevo
`Ingredient.standardDoseQuantity`/`standardDoseUnit` (ej. "1 PUMP" para
esencia de vainilla, factor de conversión `PUMP→ML` ≈ 5, estimado) —
"Agregar otro ingrediente" en el POS y los editores de receta/modificador
en `/productos` ahora capturan en esa unidad en vez de mililitros
crudos. Esto exigió que `actions/pos.ts` empezara a convertir la
cantidad de los extras libres a `baseUnit` antes de costear/descontar
inventario (`toBaseUnit()`) — antes asumía por convención que ya venía
en `baseUnit`, lo cual dejaba de ser cierto en cuanto se introdujo una
unidad de captura distinta; verificado en DB que 1 PUMP capturado
descontó 5ML reales y cobró el costo de 5ML, no de 1.

**2 bugs de stepper corregidos** (`step="0.01"` fijo donde debía ser
`"1"` para unidades discretas — nuevo helper `unitStep()` en
`lib/utils.ts`): cantidad de "Agregar otro ingrediente" en el POS, y
valor de descuento manual cuando el tipo es porcentaje.

**"A domicilio" exige cliente**: `checkout-dialog.tsx` bloquea "Confirmar
venta" si `orderType === "DOMICILIO"` sin cliente seleccionado (la
creación de cliente inline ya era general para cualquier tipo de orden,
confirmado en el código — no hizo falta tocarla). Nuevo checkbox
"¿Cómo llegó el pedido?" (Teléfono del negocio / App de delivery) —
`Sale.domicilioOrigen`, enum `DomicilioOrigen`.

**Cuentas abiertas de Mesa** (el cambio más grande): `SaleStatus` gana
`ABIERTA` — una cuenta puede quedar abierta con inventario ya
descontado de lo agregado (la bebida se prepara al pedirse, no hasta
que se cobra), mientras el cajero atiende otras cuentas. Refactor de
`actions/pos.ts`: se extrajo de `createSale` la resolución de items
(`resolveSaleItems`, variante/modificadores/sustitución/extras/vaso
automático/cálculo de consumo) y la aplicación de consumo de inventario
(`applyConsumption`) a funciones reusables — `createSale` ahora se
compone de ellas sin cambiar de comportamiento. Nuevas acciones:
`openTab` (crea la cuenta, `status:"ABIERTA"`, sin pago, con la primera
ronda de productos), `addItemsToTab` (agrega una ronda más, incrementa
`subtotal`/`total` acumulados), `closeTab` (opcionalmente agrega una
última ronda en la misma transacción, aplica el descuento sobre el
subtotal acumulado **completo**, valida pagos, pasa a `COMPLETADA`),
`listOpenTabs`/`getTabDetail` para la UI. `cart-store.ts` gana
`activeTabId` (qué cuenta se está alimentando; `null` = venta normal,
sin cambios). `CartPanel` gana el botón "Dejar cuenta abierta"/"Agregar
a la cuenta"; nuevo `OpenTabsDialog` ("Cuentas abiertas" en el header
del POS) lista las cuentas y permite retomarlas. `actions/shift.ts`
(`closeShift`) gana una guarda: no se puede cerrar un turno con cuentas
`ABIERTA` sin cobrar.

Verificado end-to-end con Playwright contra Postgres real: drilldown de
categoría→subcategoría con tarjetas y "← Atrás" en `/pos` y en
`/productos`; ícono elegido al crear una categoría nueva; costo/precio
sugerido en vivo al editar una receta ($6.36 de costo → $21.20 sugerido
a 30% food cost, verificado a mano), "Usar precio sugerido" llenando el
campo sin guardar; "Entera" preseleccionada al abrir un producto con
leche; extra de vainilla pidiendo "pump" en vez de mililitros, con
stepper subiendo de 1 en 1, y en DB: 1 pump capturado → 5ML
descontados y cobrados (no 1ML); domicilio sin cliente bloqueado, con
mensaje claro; cuenta de Mesa abierta con un producto → cuenta aparece
en "Cuentas abiertas" con su total → retomada → segunda ronda agregada
→ cobrada — confirmado en DB una sola `Sale` `COMPLETADA` con el total
acumulado de ambas rondas, 2 `SaleItem`, e inventario descontado en dos
momentos distintos (por ronda), no todo junto al final. Datos de prueba
limpiados; no se tocaron ventas ni cuentas reales.

Fuera de alcance deliberadamente: cancelar una cuenta abierta (existe
`VENTA_CANCELAR` para ventas completadas, no se extendió a `ABIERTA`),
transferir items entre cuentas/mesas, dividir el pago de una cuenta
abierta entre varios métodos (el cierre sí soporta pagos múltiples,
igual que antes), conversión de unidad real en el costo de receta
(limitación heredada de `calculateRecipeVersionCost`), % de food cost
por categoría de producto (un solo valor global por sucursal), editar
categorías de "nivel 1 agrupador" (solo categorías planas por ahora —
ver `EditCategoryDialog`/`onEditCategory` en `category-drilldown.tsx`).

## Cuentas abiertas — revisar/corregir al retomar (mismo alcance, ajuste posterior)

El usuario notó justo después de mergear "Productos + POS 2" que al
retomar una cuenta abierta solo se veía un resumen ("3 productos ·
$126"), no la lista real — y que hace falta poder corregirla (quitar un
producto o ajustar su cantidad) porque cerrar la cuenta es el momento en
que se rectifica con el cliente que todo esté bien. Se acotó el alcance:
quitar/ajustar cantidad sí, editar modificadores/extras/notas de un
producto ya registrado no (para eso se quita y se vuelve a agregar bien
en la ronda actual).

`getTabDetail` (`actions/pos.ts`) ahora regresa cada item con su `id`,
`unitPrice`, nombres de modificadores y notas (antes solo nombre/
cantidad/total) — `CartPanel` los renderiza como una lista real con
stepper +/- y botón "Quitar" por línea, encima de la ronda actual.
Nuevas acciones `removeTabItem`/`updateTabItemQuantity`: ambas
reconstruyen el consumo de inventario que ese `SaleItem` causó
(reusando `resolveSaleItems` con un item sintético armado desde lo ya
guardado — simplificación aceptada: usa la receta *activa* actual, no
la versión exacta que se usó al agregarlo, válido mientras nadie edite
esa receta en el rato que la cuenta sigue abierta) para revertirlo o
ajustar la diferencia exacta.

**Bug real encontrado en la propia verificación** (antes de dar la
función por buena): la primera versión de `updateTabItemQuantity`
quitaba el `SaleItem` viejo y creaba uno nuevo — al tener un
`createdAt` más reciente, el item ajustado saltaba al final de la
lista cada vez que se le cambiaba la cantidad, lo cual es confuso
exactamente en el momento en que el cajero está revisando el orden con
el cliente. Se corrigió actualizando el `SaleItem` existente en su
lugar (mismo id), calculando el consumo de inventario como una
diferencia real (`subtractConsumption`) entre la cantidad vieja y la
nueva, en vez de revertir todo y volver a aplicar desde cero.

**Segundo bug real encontrado**: el botón "Confirmar venta" del
checkout tenía `disabled={... || lines.length === 0 || ...}` — al
cerrar una cuenta abierta sin agregar una ronda final (el carrito
actual vacío es válido ahí, `closeTab` ya lo soporta), el botón se
quedaba deshabilitado para siempre y no dejaba cobrar. Se corrigió a
`lines.length === 0 && !activeTabId`.

Verificado con Playwright + Postgres real: cuenta con 2 productos
distintos (Chico Frío + Chico Caliente) → retomada → lista completa
visible con temperatura de cada uno → cantidad de uno ajustada de 1 a 2
sin que cambiara de posición en la lista → el otro quitado por
completo → cerrada sin ronda adicional → confirmado en DB que el
consumo de inventario neto coincide exactamente con lo que quedó
(delta correcto en cada paso, no un remove-and-reapply completo).
Datos de prueba limpiados.

## Tarjeta de lealtad pública + cupón de bienvenida (rama `tarjeta-lealtad-publica`)

El usuario pidió que al registrar un cliente reciba por WhatsApp un link
para "descargar" su tarjeta de lealtad, compatible con Apple/Google
Wallet, y que se le genere un cupón de 10% para su próxima compra.
Antes de construir nada se dejó claro que enviar WhatsApp de verdad y
generar pases nativos de Wallet requieren cuentas de terceros con
costo/verificación que el negocio no tiene todavía — **WhatsApp
Business API**, **Apple Developer Program + certificado Pass Type ID**
(para firmar el `.pkpass`), **Google Wallet Console**. El usuario eligió
explícitamente construir ahora solo lo que no depende de esas cuentas.

**Cupón de bienvenida, personal y de un solo uso**: `DiscountCode` (antes
un código genérico y reusable, sin dueño ni marca de uso) ganó
`customerId`/`usedAt` (migración aditiva — los códigos genéricos ya
existentes, con `customerId` null, siguen siendo multi-uso igual que
antes). `createCustomer` (`actions/customers.ts`) ahora, en una sola
transacción: crea el `Customer`, crea su `LoyaltyCard` **de una vez**
(antes se creaba recién hasta la primera venta, vía el `upsert` de
`applyLoyaltyStamp` en `actions/pos.ts` — ese upsert se deja intacto,
sigue sirviendo para clientes viejos sin tarjeta) y crea un
`DiscountCode` personal `BIENVENIDA-XXXXXX` (10%, sin fecha de
expiración — el pedido fue literalmente "en tu próxima compra"). Regresa
`{id, loyaltyCardCode, welcomeCouponCode}` en vez de solo `{id}`.

**Validación al redimir**: `findDiscountCodeByCode` (`actions/discounts.ts`,
usado por el botón "Validar" en el checkout) y un nuevo helper
compartido `validateAndConsumeDiscountCode` en `actions/pos.ts` (usado
por `createSale` y `closeTab` — mismo patrón de piezas reusables ya
establecido ahí) verifican, cuando el código tiene `customerId`: que
coincida con el cliente de la venta ("Este cupón es para otro
cliente.") y que no se haya usado ya ("Este cupón ya se usó."). Al
completar la venta, se marca `usedAt` dentro de la misma transacción —
si la venta falla por otra razón, la marca se revierte junto con todo
lo demás.

**Página pública `/lealtad/[code]`** — la primera ruta sin sesión de
toda la app (no existe `middleware.ts`, cada página valida sesión a
mano; esta simplemente no lo hace). Nuevo `lib/loyalty.ts`
(`getPublicLoyaltyCard`) expone un DTO mínimo pensado para ser público
— nombre, sellos, nivel, cupón de bienvenida sin usar si existe — nada
de teléfono/email/historial de compras (eso sigue siendo exclusivo de
`getCustomerDetail`/`/clientes/[id]`, de uso interno). La página
renderiza un código QR (nueva dependencia `qrcode`, generado del lado
del servidor como SVG inline, sin JS de cliente) con el mismo código
que ya usa el lector tipo teclado en checkout, el progreso de sellos, y
el cupón si sigue sin usar.

**Botón "Enviar por WhatsApp"** en los dos lugares donde se crea un
cliente (`/clientes/nuevo` vía `CustomerForm`, y la creación inline en
`checkout-dialog.tsx`): arma un link `https://wa.me/<tel>?text=...` con
`buildWhatsAppLoyaltyLink` (`lib/utils.ts`) — el cajero lo abre y lo
manda con un clic, no hay envío automático por API. Sin normalización
de código de país más allá de quitar caracteres no numéricos
(limitación conocida y documentada).

Verificado con Playwright + Postgres real: cliente nuevo con teléfono →
`LoyaltyCard`/`DiscountCode` creados en DB con los campos correctos →
link de WhatsApp armado con la URL y el cupón correctos → `/lealtad/{code}`
abierta en un contexto de navegador **sin sesión** → carga sin pedir
login, muestra QR/sellos/cupón; código inválido → mensaje de "no
encontrada", sin error; venta aplicando el cupón → 10% descontado
correctamente, `usedAt` marcado en DB; mismo código en una segunda venta
→ rechazado ("ya se usó"); cupón de un cliente aplicado con otro cliente
seleccionado → rechazado ("para otro cliente"). Datos de prueba
limpiados.

Fuera de alcance (documentado explícitamente, decisión del usuario):
envío real por WhatsApp Business API, pases nativos de Apple Wallet
(`.pkpass` firmado) y Google Wallet — las tres requieren cuentas de
terceros que el negocio no tiene todavía; el link `/lealtad/[code]` es
justo el tipo de URL que un pase nativo también necesitaría enlazar, así
que el código queda listo para conectar en cuanto existan esas cuentas.
Fecha de expiración del cupón (no se inventó una). Reenviar/regenerar un
cupón perdido desde la UI (por ahora vía Prisma Studio). Múltiples
cupones o cupones recurrentes más allá del de bienvenida.

## Sistema de diseño unificado + Apariencia en Administración (rama `diseno-sistema-unificado`)

El usuario pidió estandarizar visualmente toda la interfaz (referencia:
un dashboard tipo POS/delivery con tarjetas redondeadas, acento sólido y
nav lateral tipo píldora) y agregar una sección en Administración para
configurar tamaño de letra, tipo de letra, colores y "base del sistema"
(claro/oscuro).

Antes de construir se auditó el código existente (`grep` de hex/colores
Tailwind sueltos en `app/`+`components/`): **ya estaba limpio** — cero
hex hardcodeado, un solo uso de un color Tailwind literal
(`text-emerald-600` en un mensaje de "Guardado"), y los primitivos de
`components/ui/` (`Button`/`Card`/`Input`/`Select`/`Badge`/`Dialog`) ya
usan las variables CSS de `app/globals.css` de forma consistente en toda
la app (patrón shadcn-like). Eso cambió el alcance real: no hizo falta
reescribir páginas una por una, bastó con (1) subir la apariencia base a
nivel de esas variables/primitivos, que ya cascadea a todo, y (2) exponer
esa base como configuración real.

**`lib/theme.ts`** — única fuente de verdad de las 4 opciones
configurables, con claves cerradas (nunca un string libre desde el
cliente):
- `mode`: `claro`/`oscuro` (sin "automático" — se resuelve 100% en el
  server component raíz, así que depende de un valor guardado, no de
  `prefers-color-scheme`, para no arriesgar un mismatch de hidratación).
- `color`: 5 paletas (`cafe` default/`azul`/`verde`/`morado`/`rosa`), cada
  una con HSL de `--primary`/`--primary-foreground` para claro y oscuro.
  Solo se sobreescribe el acento — `--secondary`/`--muted` se quedan
  neutros en ambos modos a propósito, para que un acento fuerte no rompa
  contraste en el resto de la UI. El anillo de foco no tiene variable
  propia, hereda el acento vía `ring-primary`.
- `fontFamily`: `sans`(default)/`rounded`/`serif`. Se probó primero con
  pilas de fuentes de sistema (`ui-rounded`, etc.) — **no sirvió**:
  `ui-rounded` solo renderiza distinto en WebKit/Apple, en todo lo demás
  cae al mismo sans-serif de siempre y la opción "Redondeada" quedaba
  invisible. Se reemplazó por `next/font/google` autohospedado
  (`lib/fonts.ts`: Inter/Poppins/Lora, cada una expone una variable CSS
  `--font-sans`/`--font-rounded`/`--font-serif`) — se descarga una sola
  vez en build/dev, no en cada request, así que sigue sin depender de
  internet en runtime (importante para un POS que puede correr en un
  kiosco). Verificado visualmente que Poppins/Lora sí se ven distintas
  entre sí y del default.
- `fontSize`: `sm`(14px)/`md`(16px, default)/`lg`(18px), aplicado como
  `font-size` en `<html>` — a propósito escala también el spacing
  basado en rem (igual que el zoom del navegador), no solo el texto.

Todo se resuelve server-side en `app/layout.tsx` (ahora async): lee
`getThemeSettings()` y aplica `className`/`style` inline en `<html>`
(`themeCssVars()`) — cero JS de cliente para aplicar el tema, cero flash
de tema incorrecto en el primer paint.

**Persistencia**: 4 columnas nuevas en `Branch` (`themeMode`/`themeColor`/
`themeFontFamily`/`themeFontSize`, todas `String?`, migración
`20260925002920_add_theme_settings`) — mismo patrón que
`targetFoodCostPercent`: viven en `Branch` porque la sucursal sigue fija
(`DEFAULT_BRANCH_ID`) hasta Fase 5, null se resuelve a `THEME_DEFAULTS`.
Nueva `updateAppearanceSettings` en `actions/settings.ts`, mismo permiso
exclusivo de ADMINISTRADOR que ya usaba la configuración de food cost
(`CONFIGURACION_SISTEMA_GESTIONAR` vía `requirePasswordSession` +
`requirePermission`), `revalidatePath("/", "layout")` porque afecta el
layout raíz completo, no una sola página.

**UI**: nueva tarjeta "Apariencia" en `/administracion` (bajo el mismo
gate `canManageSettings` que ya ocultaba "Configuración" a roles que no
son ADMINISTRADOR — GERENTE, incluida Ana, la cuenta demo, no la ve;
verificado creando un empleado ADMINISTRADOR de prueba vía el flujo real
de "+ Nuevo empleado", probando, y desactivándolo de nuevo al terminar).
`components/administracion/appearance-form.tsx`: selects para
modo/tipografía/tamaño, swatches de color como botones circulares, mismo
patrón de guardado (`useTransition` + `router.refresh()`) que
`SettingsForm`.

**Otros ajustes de "línea de diseño"**:
- `--radius` subió de `0.5rem` a `0.75rem` en `globals.css` — como
  `tailwind.config.ts` ya ataba `rounded-md`/`rounded-lg`/`rounded-sm` a
  `var(--radius)`, esto redondeó botones/inputs/cards/diálogos en **toda**
  la app con un solo cambio, sin tocar componentes uno por uno.
- `components/layout/sidebar.tsx` pasó a `"use client"` con
  `usePathname()` para resaltar el módulo activo como píldora
  (`rounded-full bg-primary`) — antes no había ningún estado activo, los
  8 módulos se veían siempre igual.
- Modo oscuro real: `tailwind.config.ts` con `darkMode: "class"`,
  variables `.dark` nuevas en `globals.css` (solo neutros — el acento lo
  sigue resolviendo `themeCssVars` según la paleta elegida).

Verificado con Playwright + Chromium headless contra el dev server real
(sin `chromium-cli` disponible en este entorno, se instaló `playwright`
temporalmente con `--no-save` y se desinstaló al terminar — no quedó
como dependencia): login real, cambiar cada opción de apariencia y
guardar, confirmar que se aplica de inmediato en `/administracion`,
`/pos` y `/caja` sin recargar manualmente el navegador, capturas en
claro/oscuro/cada acento/cada tipografía/cada tamaño, sin errores de
consola. Datos de prueba revertidos a los defaults y empleado de QA
desactivado al final.

Fuera de alcance (no pedido, no se construyó): un color picker libre
(hex/RGB) — se prefirieron paletas curadas para que cualquier
combinación se vea bien con los tokens neutros existentes; tipografías
adicionales más allá de las 3 curadas; personalización por empleado (la
apariencia es global de la sucursal, igual que el food cost objetivo).

## Cambios de Administración — Frente 1: control de acceso + barra global (rama `cambios-administracion`)

Primer frente de un plan más grande ("cambios de administración", ver plan
guardado en la sesión) que restringe Clientes/Reportes/Compras/Productos/
Inventario a solo el rol ADMINISTRADOR y convierte la barra "Atendiendo: X"
del POS en una barra global al fondo de toda la app. Los siguientes frentes
(mejoras puntuales dentro de cada uno de esos 5 módulos) van en ramas
separadas, no en esta.

**Gate por rol, no por permiso**: nuevo `resolveRoleName(employee, branchId)`
en `lib/session.ts` — lee `employee.branches` (ya incluido por
`getCurrentEmployee()`) y devuelve el `RoleName` exacto para esa sucursal.
A propósito NO se usa `hasPermission`/`getEffectivePermissions`
(`lib/permissions.ts`) para este gate: un `EmployeePermissionOverride` (ver
schema) podría darle a un GERENTE un permiso puntual de administrador sin
hacerlo ADMINISTRADOR, y este gate debe ser duro por identidad de rol, no
por permiso efectivo. Se aplicó en las 24 páginas de estos 5 módulos
(incluidas todas sus subpáginas: `nuevo`, `[id]`, `proveedores`,
`transferencias`, `conteos`, etc.) y en las 3 páginas de Administración
(`/administracion`, `/administracion/nuevo`, `/administracion/[employeeId]`)
— antes estas últimas solo pedían permisos (`EMPLEADO_CREAR`/
`EMPLEADO_MODIFICAR`), que GERENTE sí tenía.

**Cambio de comportamiento real, ya confirmado con el usuario**: GERENTE
(la cuenta demo de Ana) perdía por completo el acceso a Administración con
este cambio, y como no había ningún empleado activo con rol ADMINISTRADOR
en la base de dev, **nadie hubiera podido entrar a promover a nadie**
(lockout total). Se resolvió promoviendo a Ana de GERENTE a ADMINISTRADOR
usando el flujo real de edición de empleado (no un script directo a la
base de datos) — confirmado con el usuario antes de hacerlo. **Ana ahora
es ADMINISTRADOR, ya no GERENTE.** BARISTA también pierde el acceso que
tenía vía permisos granulares a partes de Compras/Clientes
(`COMPRA_REGISTRAR`/`ORDEN_COMPRA_CREAR`/`CLIENTE_CONFIGURAR` siguen
existiendo en el rol pero ya no alcanzan para entrar a esas pantallas).

**Sidebar** (`components/layout/sidebar.tsx`): ahora recibe `isAdmin: boolean`
(prop obligatoria — cualquier código nuevo que renderice `<Sidebar />`
directo, en vez de vía `AuthenticatedShell`, dejará de compilar hasta que
se le pase). Los 5 módulos + "Administración" solo se renderizan si
`isAdmin`, agrupados bajo un label "ADMINISTRACIÓN".

**`components/layout/authenticated-shell.tsx`** (nuevo) reemplaza el
`<div className="flex h-screen"><Sidebar />...` que estaba duplicado
literal en las ~24 páginas raíz — un solo lugar que arma Sidebar + contenido
+ la barra global de abajo. **`components/layout/session-bar.tsx`** (nuevo,
`"use client"`): franja fija `bg-neutral-900`/`text-neutral-50` **a
propósito fuera del sistema de tokens de Apariencia** (no usa
`--primary`/`.dark`) — es un ancla visual constante para saber quién opera
el sistema, no debe cambiar con el tema elegido. Contiene "Atendiendo: X",
un `<select>` de "zona" (navegar entre secciones vía `router.push` — se
confirmó con el usuario que "zona" es esto, navegación entre secciones de
la UI, no un concepto nuevo de sucursal/estación física) y "Cambiar de
empleado" (antes duplicado en `pos-workspace.tsx`, `shift-summary.tsx` y
`administracion/page.tsx`, ahora vive solo aquí). `PosWorkspace` conservó
solo sus botones propios de turno ("Cuentas abiertas"/"Movimiento de caja"),
ya no la identidad/logout.

**`/administracion` como hub**: ahora siempre muestra Configuración y
Apariencia (antes condicionadas a `CONFIGURACION_SISTEMA_GESTIONAR`, que ya
no hace falta comprobar aparte — solo ADMINISTRADOR llega a esta página, y
ADMINISTRADOR ya tiene ese permiso por definición en `prisma/seed.ts`), más
5 tarjetas de acceso rápido a Clientes/Reportes/Compras/Productos/
Inventario. Las rutas de esos 5 módulos no se movieron (siguen en
`/clientes`, `/reportes`, etc.) — solo cambió quién puede verlas/entrar.

Verificado con Playwright (Chromium headless, `playwright` instalado y
desinstalado con `--no-save`, no quedó como dependencia) contra Postgres
real: Ana (ya ADMINISTRADOR) ve los 8 módulos con el label "ADMINISTRACIÓN",
la barra global se ve en `/pos`/`/administracion`, el selector de zona
navega correctamente, "Cambiar de empleado" cierra sesión; un empleado
BARISTA de prueba (creado y luego desactivado vía el flujo real
"+ Nuevo empleado", PIN de prueba) queda con sidebar de solo Punto de
Venta/Caja y es redirigido a `/pos` (o a `/administracion/login` en el caso
de `/administracion`, por `requirePasswordSession`) al intentar entrar a
cualquiera de los 5 módulos por URL directa. Sin errores de consola.

**Adenda — el gate de página no bastaba**: el usuario notó, con razón, que
ocultar la página no impide que la Server Action detrás siga aceptando el
permiso granular de siempre (ej. un BARISTA con `CLIENTE_CONFIGURAR` o
`ORDEN_COMPRA_CREAR` en la matriz de `prisma/seed.ts` podía en teoría seguir
llamando `createDiscountCode`/`createPurchaseOrder`/etc. aunque ya no viera
el botón). Se agregó `requireAdminRole(employeeId, branchId)`
(`lib/permissions.ts`) — mismo principio que `resolveRoleName` pero
resuelto con una query propia para Server Actions que no tienen ya cargado
el empleado completo — y se aplicó, tras auditar caso por caso quién llama
a cada función (`grep` de cada nombre de acción contra todo `components/` y
`app/`), a las 19 Server Actions que son exclusivas de estos módulos:
`createSupplier`/`updateSupplier`/`upsertIngredientSupplier`/
`createPurchaseOrder`/`receivePurchaseOrder` (`actions/purchases.ts`),
`createIngredient`/`createProductWithRecipe`/`addVariantToProduct`/
`updateVariantRecipe`/`updateProductCategory` (`actions/recipes.ts`),
`adjustInventoryStock` (`actions/inventory.ts`),
`createTransferManifest`/`markTransferInTransit`/`receiveTransfer`/
`cancelTransferManifest` (`actions/transfers.ts`),
`createPhysicalCount`/`approvePhysicalCount` (`actions/counts.ts` — esta
última gatea sobre `approver.id`, no `input.employeeId`, porque quien
aprueba un conteo se identifica con un PIN aparte, un empleado distinto de
quien lo capturó), `createDiscountCode`/`toggleDiscountCodeActive`
(`actions/discounts.ts`), y `createEmployee`/`updateEmployee`
(`actions/employees.ts`, vía el helper ya existente `requireEmployeeManager`,
que ahora también exige `resolveRoleName(actor, branchId) ===
"ADMINISTRADOR"` antes del permiso).

**A propósito NO se tocaron** `createCustomer`/`updateCustomer`
(`actions/customers.ts`) ni `findDiscountCodeByCode` (`actions/discounts.ts`,
aplicar un cupón en checkout): las tres se usan también desde
`components/pos/checkout-dialog.tsx` — un cajero cualquiera sigue pudiendo
dar de alta un cliente o aplicar un cupón al cobrar, eso es una función real
del POS, no una "opción de administrador" que se coló. Gatearlas habría
roto ese flujo. Tampoco se tocó `fetchVariantRecipeDetail`
(`actions/recipes.ts`, lectura pura sin `employeeId` en su firma) — es de
solo lectura y de bajo riesgo; agregarle el gate hubiera requerido cambiar
su firma para recibir un `employeeId` que hoy no tiene, sin necesidad real.

Verificado por revisión de código + `npm run typecheck` (no hay una manera
directa de simular un cajero real invocando la Server Action sin pasar por
la UI ya oculta, sin reimplementar el protocolo interno de invocación de
Server Actions de Next).

Pendiente explícito (frentes siguientes del mismo plan, ramas separadas):
estadísticas de clientes (edad/género) + top de productos comprados,
filtros avanzados en Reportes (hora pico, canal, categoría/tipo de bebida
en Recetas), recepción parcial reabrible + cancelar en Compras + alerta de
stock bajo ahí mismo, arreglar la selección de tamaño/variante en Productos
para que sea tarjetas (no menú lateral), y CRUD real de insumos + migrar
`IngredientCategory` de enum a tabla en Inventario.

## Cambios de Administración — Frente 6: CRUD de insumos y categorías en Inventario (rama `cambios-administracion`)

Segundo frente del mismo plan, implementado antes que Compras (Frente 4)
porque ese depende de `Ingredient`/`IngredientCategory` ya estables — ver
"Orden recomendado" en el plan de la sesión.

**Migración de schema (`20260927210000_ingredient_category_to_table`)**:
`IngredientCategory` pasó de enum fijo (`CAFE|JARABES|LECHE|TOPPINGS|
INSUMOS`) a modelo real (mismo patrón que `ProductCategory`, sin jerarquía
— las categorías de insumo son planas). Migración escrita a mano (no
`prisma migrate dev`, que se niega a generar un paso destructivo con datos
existentes sin confirmación interactiva): crea `ingredient_categories`,
siembra las 5 categorías **usando el texto del enum como `id`
determinístico** (`'CAFE'`, `'LECHE'`, etc. — no un cuid nuevo), agrega
`Ingredient.categoryId` nullable, hace `UPDATE ... SET "categoryId" =
"category"::text` para el backfill, recién entonces exige `NOT NULL` y
borra la columna/enum viejos. Verificado antes y después de aplicar
(conteo por categoría en Postgres real): los 27 insumos existentes
conservaron su categoría exacta. El truco de usar el texto del enum como
`id` de la fila nueva es lo que permitió que checks existentes como
`ingredient.categoryId === "LECHE"` (`findBaseMilkLine` en
`actions/recipes.ts`, `excludedCategories`/`substitutionCategories` en
`actions/pos.ts`) siguieran funcionando **sin** tener que agregar un
`include: { category: true }` en cada lugar que solo necesitaba comparar
la categoría, no mostrar su nombre.

**Alcance real de la migración de código**: `category: X` → `categoryId:
X` en `prisma/seed-demo.ts`/`prisma/seed-lapso.ts` (creación de insumos) y
en cada `IngredientOption`/`InventoryOverviewItem`/etc. que traía el campo
como string plano — la mayoría de estos consumían el valor solo como
passthrough (nunca se leía en ningún componente), así que renombrar fue
suficiente sin agregar joins nuevos. Única función que de verdad necesitó
el `include: { category: true }` para mostrar el **nombre**: `lib/
inventory.ts` `getInventoryOverview()` (nueva UI de Inventario).

**CRUD nuevo, todo en `actions/inventory.ts`** (mismo permiso ya usado por
`createIngredient`, `INVENTARIO_CREAR_ITEM`, más el gate de rol
`requireAdminRole` de Frente 1): `updateIngredient`, `deleteIngredient`,
`createIngredientCategory`, `updateIngredientCategory`,
`deleteIngredientCategory`. **Sin borrado suave, pero con dos capas de
protección**: `deleteIngredient` primero revisa a mano
`recipeItems`/`modifierOptions` — las dos únicas relaciones con FK
**opcional** hacia `Ingredient` (una línea de receta puede apuntar a un
ingrediente compuesto en vez de uno atómico; una `ModifierOption` "base"
no referencia ninguno) — porque ahí Postgres pondría la FK en `NULL` en
vez de bloquear el borrado, corrompiendo silenciosamente una receta o un
modificador ya usado. Todo lo demás (compras, movimientos, stock, lotes,
conteos, transferencias, historial de costo, punto de reorden) tiene FK
**obligatoria** — el `RESTRICT` de Postgres ya lo bloquea, se atrapa el
error (`Prisma.PrismaClientKnownRequestError`, código `P2003`) y se
traduce a un mensaje legible. `deleteIngredientCategory` hace el chequeo
proactivo equivalente (`_count.ingredients > 0`) antes de intentar borrar.

**UI nueva (`components/inventario/`)**: `inventory-workspace.tsx`
reemplaza el acordeón-por-categoría que había antes (`inventory-overview.tsx`,
borrado) reusando **sin modificar** el mismo `CategoryDrilldown` compartido
por `/pos` y `/productos` — las categorías de insumo, al ser planas (sin
`parentId`), caen solas en la rama "standalone" del componente y se
renderizan igual que las categorías de nivel 1 de Productos (píldoras a la
izquierda, tarjetas de insumo en el área principal), sin necesidad de
generalizarlo como se especulaba en el plan. `ingredient-form-dialog.tsx`/
`category-form-dialog.tsx` (crear+editar en un solo diálogo cada uno, mismo
patrón que `EditCategoryDialog` de Productos) y `CategoryIconPicker`
(`components/productos/category-icon-picker.tsx`, ya genérico) reusado tal
cual para el ícono de categoría de insumo.

**Dos bugs reales encontrados y corregidos durante la verificación**
(Playwright + Postgres real):
1. `IngredientFormDialog`/`CategoryFormDialog` quedan montados de forma
   permanente en `InventoryWorkspace` (para poder abrirse/cerrarse sin
   perder el resto del estado del workspace), con `open`/`ingredient`/
   `category`/`defaultCategoryId` cambiando por prop — un `useState`
   inicial **no se vuelve a evaluar** en cada apertura. Sin corregir esto,
   "+ Nuevo insumo" en cualquier categoría creaba siempre el insumo en la
   primera categoría de la lista (`categories[0]`), no en la que se estaba
   viendo. Corregido con un `useEffect` que resincroniza los campos cuando
   `open` pasa a `true` (mismo patrón que ya usaba `AdjustStockDialog`,
   que sí lo hacía bien desde antes).
2. `CategoryDrilldown` fija su categoría activa en un `useState` inicial y
   nunca la reconcilia si esa categoría desaparece de la lista — invisible
   en POS/Productos (esas categorías no se borran en vivo hoy), pero
   Inventario sí permite borrar la categoría que se está viendo, y borrarla
   dejaba la pantalla en "No hay categorías todavía" aunque quedaran otras.
   Corregido **sin tocar el componente compartido**: `key={categories.map(c
   => c.id).join(",")}` en el `<CategoryDrilldown>` de
   `inventory-workspace.tsx` fuerza un remount (y un `activeTopId` fresco)
   cada vez que cambia el set de categorías.

Verificado end-to-end: crear categoría → crear insumo en ella → editarlo →
intentar borrar la categoría con el insumo todavía dentro (bloqueado, con
mensaje) → borrar el insumo → borrar la categoría (ahora sí, cae de
vuelta a la primera categoría sin quedar en blanco) → confirmar que las 5
categorías/27 insumos sembrados originales siguen intactos → confirmar que
`/productos` (que ahora también depende de las categorías de insumo reales
para su propio "+ Nuevo ingrediente" inline) y `/pos` siguen funcionando
sin errores de consola.

## Cambios de Administración — Frente 4: recepción parcial reabrible, cancelar y stock bajo en Compras (rama `cambios-administracion`)

Tercer frente del mismo plan. Todo en `actions/purchases.ts` salvo donde
se indica.

**Recepción reabrible**: `PurchaseOrderStatus.PROVEIDA_PARCIALMENTE` deja
de ser terminal (decisión confirmada con el usuario en el plan original,
antes de tocar código) — `receivePurchaseOrder` ahora acepta `status ===
"CREADA" || "PROVEIDA_PARCIALMENTE"`. `PurchaseOrderItem.receivedQuantity`
pasó de "lo recibido en esta pasada" (se sobreescribía) a **acumulado
entre pasadas** — cada pasada nueva valida contra lo que falta
(`orderedQuantity - receivedQuantity` ya acumulado, rechaza recibir más de
eso) y sólo entonces suma. El estado final (`PROVEIDA` vs
`PROVEIDA_PARCIALMENTE`) se recalcula sobre el acumulado real de **todos**
los ítems de la orden, no solo los tocados en la pasada actual — un ítem
ya completado en una pasada anterior debe seguir contando como completo
aunque la pasada nueva no lo toque. Los efectos de inventario (`InventoryStock`,
`IngredientBatch`, `InventoryMovement`) ya eran correctamente
incrementales por pasada desde antes (cada pasada mueve solo lo que llegó
en ella) — no hicieron falta cambios ahí. `lib/purchases.ts`
`PurchaseOrderItemDetail` ganó `pendingQuantity` (`orderedQuantity -
receivedQuantity`, clamp a 0) para que `ReceiveOrderForm` (`components/
compras/receive-order-form.tsx`) precargue el campo con lo que **falta**,
no con el total original, y muestre "recibido hasta ahora" cuando aplica;
un ítem ya completo en una pasada anterior se muestra de solo lectura
("Ya se recibió por completo"), sin input.

**Cancelar orden**: nueva `cancelPurchaseOrder`, solo si `status ===
"CREADA"` (nunca sobre algo con recepción parcial o total ya aplicada, para
no dejar inventario/costo ya movido inconsistente con el estado de la
orden). Nuevo `components/compras/cancel-order-button.tsx` (confirmar con
un segundo click, mismo patrón que otros botones destructivos del
proyecto).

**Editar orden**: nueva `updatePurchaseOrder`, también exclusiva de
`status === "CREADA"` — borra y recrea las líneas de la orden (seguro
solo porque en CREADA no hay `IngredientBatch` todavía referenciándolas).
`NewOrderForm` (`components/compras/new-order-form.tsx`) ganó un prop
opcional `existingOrder` que lo vuelve un formulario de edición en vez de
creación (mismo componente para ambos casos). Nuevo
`components/compras/purchase-order-detail-view.tsx` (client) reemplaza la
lógica que vivía inline en la página de detalle: alterna entre la vista
normal (con botones "Editar"/"Cancelar orden", solo en `CREADA`) y
`NewOrderForm` en modo edición.

**Bug real encontrado y corregido en la verificación** (Playwright +
Postgres real, mismo patrón que los dos de Inventario en el Frente 6, ver
[[feedback-stale-state-mounted-dialogs]]): editar una orden reemplaza sus
`PurchaseOrderItem` con **ids nuevos** (borra y recrea). Al volver de modo
edición a la vista normal, `ReceiveOrderForm` se monta de nuevo con la
`order` (todavía la de antes de guardar, sin refrescar) — pero la
revalidación automática de Server Actions de Next (cualquier `Server
Action` que llama `revalidatePath` refresca sola los server components de
la ruta actual, sin necesitar un `router.refresh()` explícito) le entrega
casi de inmediato al mismo `ReceiveOrderForm` **ya montado** una `order`
con los ids nuevos — pero su estado interno `lines` (inicializado una sola
vez al montar) seguía apuntando a los ids viejos. Resultado: `lines.find(id
=> ...)` no encontraba nada, `undefined!.receivedQuantity` tronaba la
pantalla con un `TypeError` real (reproducido y confirmado con el stack
completo antes de corregir). Arreglado igual que el bug de
`CategoryDrilldown` en Inventario: `key={order.items.map(i =>
i.id).join(",")}` en `<ReceiveOrderForm>` fuerza un remount limpio
cualquier vez que cambie el set de ids de línea.

**Insumos con stock bajo**: nueva tarjeta en `app/compras/page.tsx`
reusando `getInventoryOverview()` (`lib/inventory.ts`, ya calcula
`isLow` contra `ReorderPoint`, sin cambios ahí). Simplificación consciente
respecto al plan original: el link "Pedir →" manda a `/compras/nueva` sin
prellenar el insumo (el plan hablaba de prellenarlo) — prellenar hubiera
requerido pasar el insumo por query param y que `NewOrderForm` lo
consumiera, alcance no crítico para lo pedido. **No se pudo probar
visualmente con datos reales**: no hay ningún `ReorderPoint` sembrado hoy
en la base de dev (`lib/inventory.ts` ya lo documentaba como pendiente
antes de este frente) y no existe todavía UI para crear uno — la tarjeta
solo se verificó por code review + typecheck, no en el navegador con un
insumo realmente bajo de stock.

Verificado end-to-end (Playwright + Postgres real): crear orden → recibir
parcialmente (5 de 10) → confirma `PROVEIDA_PARCIALMENTE` → recibir el
resto (5 más) → confirma `PROVEIDA`, `pedido 10 · recibido 10`, y en DB dos
`InventoryMovement` tipo `COMPRA` de 5 cada uno (no uno de 10 ni
duplicado) → crear otra orden y cancelarla → confirma que ya no muestra
ni "Editar" ni el formulario de recepción → crear una tercera orden,
editarla (cambiar un valor de línea), guardarla → confirma que la vista
de recepción vuelve a mostrarse sin errores con los datos ya actualizados
(antes del fix, esto era exactamente lo que producía el `TypeError` de
arriba). Datos de prueba (3 órdenes: una recibida, una cancelada, una
editada) se quedaron en la base de dev — no hay acción de borrado de
órdenes por diseño, y no representan un problema real (mismo criterio ya
aplicado a otros artefactos de verificación en este proyecto).

## Cambios de Administración — Frente 5: variantes como tarjetas en Productos (rama `cambios-administracion`)

Cuarto frente del mismo plan, el más chico de los seis — un bug de UX
concreto que el usuario reportó con un ejemplo exacto: al editar un
producto (su ejemplo: Chocolates y Tés → Chai → Chai Caliente), elegir el
tamaño ("Chico") lo mandaba a un menú angosto a la izquierda en vez de
aparecer como tarjeta igual que el resto del drilldown de categoría →
producto — rompía la continuidad del patrón. `docs/CONTINUE.md` (sección
"Productos + POS 2") ya documentaba que `VariantNav` había quedado
deliberadamente sin ese rediseño cuando se introdujo `CategoryDrilldown` en
esa fase.

**`components/productos/variant-nav.tsx` borrado**, reemplazado por
`components/productos/variant-card.tsx` (`VariantCard`/`AddVariantCard`,
mismo lenguaje visual que `ProductCard`: `rounded-2xl`, `aspect-square`,
clic para abrir). En `productos-workspace.tsx`: el estado `"product-summary"`
se renombró a `"product-variants"` y ahora renderiza una grilla de
`VariantCard` (una tarjeta por tamaño/variante, con temperatura/precio/
badge de inactiva) en el área principal a todo lo ancho — ya no hay
columna lateral angosta de 192px. `"add-variant"`/`"edit-variant"` también
pasaron a ocupar todo el ancho, con un breadcrumb "← <nombre del
producto>" para volver a la grilla de variantes (en vez de que
`VariantNav` sirviera de nav lateral persistente en esas dos vistas
también). El breadcrumb "← Categorías" para volver del todo al drilldown
de categorías se mantiene igual que antes.

Verificado con Playwright siguiendo el **mismo path exacto que reportó el
usuario** (Chocolates y Tés → Chai → producto → tamaño): los 10 tamaños de
"Chai" aparecen como tarjetas en el área principal (Chico/Caliente,
Chico/Fría, Grande/Frappé, etc., cada una con su precio), clic en una
abre el formulario de edición de esa variante con el breadcrumb de
regreso, y el breadcrumb regresa limpiamente a la grilla de tarjetas. Sin
errores de consola — a diferencia de los Frentes 4 y 6, este no encontró
ningún bug de estado obsoleto nuevo (no hay ids que cambien entre
renders aquí, el riesgo de [[feedback-stale-state-mounted-dialogs]] no
aplicaba).

## Cambios de Administración — Frente 2: demografía + top de productos en Clientes (rama `cambios-administracion`)

Quinto frente del mismo plan. `Customer.birthDate` ya existía y ya se
capturaba en `CustomerForm` — la "edad" se deriva de ahí, sin campo nuevo.
Lo único que faltaba de verdad era género.

**Nuevo `Customer.gender`**: enum real `CustomerGender` (`FEMENINO`/
`MASCULINO`/`OTRO`), nullable — migración puramente aditiva
(`20260927212852_add_customer_gender`), los clientes existentes se quedan
sin dato. `CustomerForm` (`components/clientes/customer-form.tsx`) ganó un
select "Género (opcional, solo para estadísticas)" con una cuarta opción
"Prefiere no decir" (value `""`, no se manda).

**Bug real encontrado y corregido antes de que llegara a producción**
(por inspección de código, no en el navegador — ver nota de alcance más
abajo): `updateCustomer` (`actions/customers.ts`) hace **reemplazo
completo** del registro — necesario para que el formulario de
Administración pueda limpiar un campo (si no se reenvía `birthDate`, lo
pone en `null`). Pero `updateCustomer` también se llama desde
`components/pos/checkout-dialog.tsx` para un propósito totalmente
distinto: actualizar solo la dirección de entrega cuando el pedido es "A
domicilio". Ese call site nunca conocía `birthDate` (`CustomerOption`,
el tipo del picker de clientes en POS, no lo traía) — cualquier cajero
que corrigiera una dirección de entrega **le borraba la fecha de
nacimiento al cliente sin darse cuenta**, un bug ya latente desde que se
agregó la edición de domicilio en "Productos + POS 2", que iba a
empeorar al agregar género al mismo patrón. Corregido agregando
`birthDate`/`gender` a `CustomerOption` (`lib/customers.ts`,
`getCustomerOptions()`) y reenviándolos de vuelta en la llamada de
`checkout-dialog.tsx` — el registro sigue siendo reemplazo completo, pero
ahora el caller que no debería tocar esos campos los reenvía intactos en
vez de omitirlos.

**Top productos por cliente**: `getCustomerDetail` (`lib/customers.ts`)
ahora hace una segunda consulta (todo el historial de ventas
`COMPLETADA` del cliente, no solo las últimas 20 que se muestran en
"Historial de compras" — para que el ranking sea sobre el historial
completo) y agrega por `productVariantId` con el mismo patrón `Map`
de `getStatsReport` (`lib/reports.ts`), no un `groupBy` de Prisma. Nueva
tarjeta "Top productos" en `app/clientes/[id]/page.tsx`, antes del
historial existente (no lo reemplaza).

**Estadísticas de clientes**: nueva `getCustomerDemographics()`
(`lib/customers.ts`) — agrupa por rango de edad (6 buckets fijos más "Sin
dato", calculado desde `birthDate` al vuelo, sin guardar edad) y por
género (incluye "Sin dato" en vez de excluir clientes sin capturar, para
que el total siempre cuadre). Nueva página `/clientes/estadisticas`,
enlazada desde `/clientes` junto a "Códigos de descuento".

Verificado con Playwright + Postgres real: capturar fecha de nacimiento y
género en un cliente con historial de compras real → la tarjeta "Top
productos" del cliente refleja las cantidades correctas ordenadas de
mayor a menor → `/clientes/estadisticas` cuenta ese cliente en su bucket
de edad y género correctos, y a los demás clientes (sin dato) en "Sin
dato". **Alcance de la verificación**: el fix del bug de
`checkout-dialog.tsx` (birthDate/gender sobreviviendo una actualización de
domicilio) se verificó por inspección de código + `npm run typecheck`, no
completando una venta real "A domicilio" en el navegador — hubiera
requerido armar un carrito completo en POS solo para ese caso, y la
corrección en sí (reenviar dos campos que ya se leían del mismo objeto)
es de bajo riesgo una vez entendido cómo Prisma `update()` trata campos
ausentes vs. explícitos.

## Cambios de Administración — Frente 3: filtros avanzados en Reportes (rama `cambios-administracion`)

Sexto y último frente del plan original de "cambios de administración".

**`/reportes/estadisticas`** (`lib/reports.ts` `getStatsReport`, `app/
reportes/estadisticas/page.tsx`): tres agregaciones nuevas, mismo patrón
`Map` ya usado ahí para `dailySales`/`topProducts` —
- `hourlySales` (hora del día 0-23, **en UTC** — mismo criterio ya
  aceptado en este archivo para el bucketing por día
  (`toISOString().slice(0,10)`), se mantuvo consistente en vez de
  introducir una segunda convención de huso horario para esto).
- `channelSales` (agregado por `Sale.orderType` — "Mesa"/"Para llevar"/
  "A domicilio", mismas etiquetas que `cart-panel.tsx`). Simplificación
  consciente respecto al plan original: es un resumen por canal, no una
  matriz cruzada producto × canal — un cruce completo hubiera sido mucho
  más UI para una utilidad marginal a la escala actual.
- `sales` (detalle venta por venta del rango — ya se podía acotar a un
  solo día con `DateRangePicker` existente, from=to; lo que faltaba era
  poder ver el detalle, no solo el agregado de ese día).

Card nueva "Hora pico" en el resumen superior (el bucket de `hourlySales`
con más ventas).

**`/reportes/recetas`** (`getRecipeCostReport`): ganó un segundo parámetro
opcional `{categoryId?, temperature?}`, aplicado directamente en el
`where` de Prisma (antes no aceptaba ningún filtro, ni siquiera traía
categoría/temperatura en el `include`). Nuevo `components/reportes/
recipe-report-filters.tsx` (dos `<Select>`, mismo patrón de
`router.push` con `URLSearchParams` que `DateRangePicker`) — categorías
reales vía `getProductCategories()` (ya existente, usado en Productos),
temperatura contra los 3 valores del enum `VariantTemperature`. Cada
tarjeta de receta ahora muestra su categoría/temperatura como subtítulo,
antes no se mostraba en absoluto.

**Bug real encontrado y corregido, no introducido por este frente pero
sí por el anterior propio**: al verificar visualmente `/reportes/
estadisticas` apareció el indicador de "1 Issue" del overlay de dev de
Next — la consola tenía un error real de React: `Encountered two children
with the same key... Chai-Chico`. La lista "Productos más vendidos" usaba
`` `${productName}-${variantName}` `` como `key` en vez del
`productVariantId` único que la propia agregación ya traía como llave del
`Map` — dos variantes distintas con el mismo nombre de producto+variante
colisionaban. Se agregó `productVariantId` a `TopProductStat`
(`lib/reports.ts`) y se corrigió la key en la página. **Se encontró el
mismo patrón exacto, ya introducido por mí en el Frente 2** (`CustomerTopProduct`
en `lib/customers.ts`, la tarjeta "Top productos" de un cliente) — corregido
igual, agregando `productVariantId` ahí también. Ninguno de los dos había
tronado nada (React tolera keys duplicadas con una advertencia, no un
crash), pero sí era el tipo de bug que "puede causar que hijos se dupliquen
o se omitan" según la advertencia — se verificó explícitamente que la
consola queda limpia después del fix.

Verificado con Playwright + Postgres real contra datos ya existentes en
dev (ventas de sesiones anteriores): "Hora pico" calculado correctamente,
"Ventas por hora"/"Ventas por canal"/"Detalle de ventas" pobladas y
coherentes con el resumen superior; en `/reportes/recetas`, filtrar por
temperatura "Caliente" acotó la lista de 138 a 16 recetas. Sin errores de
consola tras el fix del key duplicado.

Con esto quedan cerrados los 6 frentes del plan de "cambios de
administración" (mergeado a `main` en el PR #16).

## Tema en el POS + cobro inline (rama `pos-tema-y-cobro-inline`)

El usuario probó el POS ya con Apariencia funcionando y encontró que
cambiar el color en Administración no se reflejaba ahí — más un color
libre (hex/color picker) en vez de las 5 paletas curadas, más poder
personalizar el color de fondo — y pidió dos cambios de flujo: que
"Cobrar" abra un panel inline debajo del botón, no un popup, y que el
cliente se escoja desde la comanda (debajo de Mesa/Para llevar/A
domicilio), no hasta entrar a cobrar.

**El acento no llegaba al POS — bug real, no solo falta de alcance**:
`components/pos/*` usaba `posAccentClass`/`posAccentBorderClass`
(`lib/utils.ts`), definidas como naranja fijo (`bg-orange-500`) **a
propósito** desde el reskin "Purr'Coffee" — el comentario original decía
explícitamente que no debían tocar `--primary` porque en ese momento no
existía ningún sistema de tema real que hubiera que respetar. Con
Apariencia ya construida, esa decisión quedó obsoleta: se redefinieron
esas dos constantes a `bg-primary`/`border-primary` — un cambio de una
línea que hace que todo `components/pos/*` (pastillas de tipo de venta,
botón Cobrar, tipo de leche, método de pago, etc.) seguido el acento
elegido en Apariencia, sin tocar los ~8 lugares que las usan.

**Acento y fondo como hex libre, no paleta cerrada** (`lib/theme.ts`):
`COLOR_PALETTES` (5 paletas curadas con variantes claro/oscuro a mano) se
reemplazó por hex libre + contraste calculado en código — `hexToHslString`
(conversión estándar RGB→HSL) y `contrastForegroundHsl` (luminancia
relativa WCAG: decide si el texto encima debe ser casi blanco o casi
negro, en vez de curar un "foreground" por cada color posible). Nuevo
`Branch.themeBackgroundColor` (columna aditiva, migración
`20260928020244_add_theme_background_color`) — cuando tiene valor,
sobreescribe `--background`/`--foreground`; cuando es `null`, el fondo
sigue siendo el que ya definía `mode` (claro/oscuro) en `app/globals.css`.
A propósito **no** se re-derivan `--muted`/`--border`/`--secondary` desde
el fondo custom — quedan atados a `mode`, para no requerir todo un
sistema de derivación de paleta neutra a partir de un solo hex.
`AppearanceForm` (`components/administracion/appearance-form.tsx`) ganó
un `<input type="color">` + campo de hex para el acento (con 5 sugerencias
rápidas, ya no una lista cerrada) y un checkbox "Personalizar color de
fondo" que revela el mismo patrón para el fondo.

**Cobro inline, sin `<Dialog>`** — refactor de `components/pos/`:
`checkout-dialog.tsx` (un `<Dialog>` centrado que hacía de todo: elegir
cliente, domicilio, descuento, método de pago, confirmar) se partió en
tres piezas:
- `customer-picker.tsx` (nuevo): búsqueda/selección/creación de cliente +
  domicilio (dirección/origen) — vive ahora en el header de `CartPanel`,
  debajo del selector Mesa/Para llevar/A domicilio, siempre visible sin
  necesidad de llegar a "Cobrar".
- `checkout-form.tsx` (nuevo): descuento/método de pago/total/confirmar —
  lo que antes era el cuerpo de `CheckoutDialog`. Recibe
  cliente/domicilio como props de solo lectura (`CartPanel` es quien los
  posee de verdad, porque `CustomerPicker` y `CheckoutForm` son hermanos
  que ambos los necesitan).
- `cart-panel.tsx` (reescrito): gana un estado `view: "cart" | "checkout"`
  — "Cobrar" ya no abre un diálogo, cambia `view` a `"checkout"`, lo que
  reemplaza la lista del carrito + su pie por `<CheckoutForm>` **en el
  mismo panel, en el mismo lugar de la pantalla** (con un botón "← Atrás"
  para volver). `pos-workspace.tsx` dejó de montar `<CheckoutDialog>`
  como hermano flotante — `CartPanel` ahora es autosuficiente para todo
  el flujo de cobro, solo necesita `customers` como prop (antes solo se
  la pasaban al diálogo).

Verificado con Playwright + Postgres real: cambiar el acento a azul
(`#1d4ed8`) + fondo a lavanda (`#eef2ff`) en Apariencia y confirmar que
`/pos` los refleja de inmediato (pastilla activa, botón Cobrar, fondo de
toda la pantalla — antes hubiera seguido naranja/blanco pase lo que
pase); confirmar que el campo de cliente ya aparece en la comanda sin
haber tocado "Cobrar"; completar una venta real de punta a punta
(agregar Malteada con sabor Chocolate, cobrar, confirmar) y verificar en
Postgres que la venta y sus modificadores quedaron correctos, sin ningún
`[role="dialog"]` abierto durante el cobro. Tema de prueba revertido a
los defaults (`#5a3a24`, sin fondo custom, claro) al terminar.

## Reestructuración de Administración — Frente A: Dashboard, Empleados y Configuración como secciones propias (rama `administracion-dashboard-y-menus`)

El usuario probó Administración ya con los 6 frentes anteriores y pidió
una reorganización grande: sacar Códigos de descuento y Estadísticas de
Clientes (nuevo módulo "Promociones" + Reportes rediseñado, ver plan
completo en el próximo frente), convertir `/administracion` en un
dashboard, y separar Empleados y Configuración/Apariencia en secciones de
menú propias — "como Clientes", ya no embebidas en la pantalla de
Administración. Se decidió (`AskUserQuestion`) que Promociones se
detecta y aplica sola en el POS (no solo un catálogo manual) y que el
Dashboard muestra KPIs del día + alertas — ver plan aprobado guardado en
esa conversación para el resto de los frentes (C: Descuentos, B:
Reportes, D: Promociones), este es solo el Frente A (navegación).

**`/empleados`** (nuevo, mismo patrón que `/clientes`): se movió
`app/administracion/nuevo` → `app/empleados/nuevo`,
`app/administracion/[employeeId]` → `app/empleados/[employeeId]`, y la
tarjeta "Empleados" de `app/administracion/page.tsx` se volvió
`app/empleados/page.tsx`. `components/administracion/employee-form.tsx`
→ `components/empleados/employee-form.tsx` (mismo componente, solo
`router.push` apunta a `/empleados`). `actions/employees.ts` sin cambios
de lógica, solo sus `revalidatePath("/administracion")` → `/empleados`.

**`/configuracion`** (nuevo): las tarjetas "Configuración" (% food cost)
y "Apariencia" se movieron a `app/configuracion/page.tsx` bajo un único
título "Configuración del sistema" — es el lugar donde, según el
usuario, caben más opciones de sistema en el futuro.
`components/administracion/{settings,appearance}-form.tsx` →
`components/configuracion/`, sin cambios internos.
`actions/settings.ts`: `revalidatePath("/administracion")` (en
`updateTargetFoodCostPercent`) → `/configuracion`; `updateAppearanceSettings`
sigue revalidando `"/", "layout"` (afecta toda la app, no solo esta
página).

**`/administracion` → Dashboard**: reescrito por completo. 3 KPIs del
día vía funciones que ya existían — `getStatsReport(inicio de hoy, fin de
hoy)` (`lib/reports.ts`) para ventas/ticket promedio, `getOpenShift`
(`lib/catalog.ts`, mismo helper que ya usa `/caja`) para el estado del
turno, `getInventoryOverview().filter(i => i.isLow)` (`lib/inventory.ts`,
mismo criterio que la tarjeta de stock bajo de `/compras`) para las
alertas. La grilla de accesos rápidos se mantiene (Clientes/Reportes/
Compras/Productos/Inventario) y gana Empleados/Configuración — Descuentos
y Promociones se agregan aquí cuando existan sus rutas (Frentes C/D).

**Sidebar/barra global**: `components/layout/sidebar.tsx` y
`session-bar.tsx` ganan entradas para Empleados y Configuración
(`adminOnly: true`, mismo patrón ya establecido) — Administración pasó a
usar el ícono `LayoutDashboard` en vez de `Settings` (que ahora es de
Configuración) y se reordenó primero dentro del bloque de admin (es la
página de aterrizaje/resumen, no un módulo más de la lista).

Verificado con Playwright + Postgres real (login como Ana): los 3 KPIs
del Dashboard muestran datos reales (turno abierto MATUTINO, 0 ventas de
hoy — correcto, no se hizo venta de prueba ese día), `/empleados` lista
los 8 empleados reales y el CRUD completo funciona (se creó "QA Frente
A", se verificó que aparece, se desactivó como limpieza), `/configuracion`
carga ambas tarjetas (food cost e input de apariencia) sin errores de
consola. `npm run typecheck` limpio.

## Reestructuración de Administración — Frente C: Códigos de descuento como módulo propio de menú (rama `administracion-dashboard-y-menus`)

Segundo frente del mismo plan grande que el Frente A (ver esa sección
arriba para contexto completo). Códigos de descuento deja de vivir
dentro de Clientes (`/clientes/descuentos`) y se vuelve un módulo de
menú propio (`/descuentos`), con diseño de tarjetas + filtros — el mismo
patrón que se usará para Promociones en el Frente D.

**Schema**: nuevo enum `DiscountCodeCategory` (`CLIENTE_ESPECIFICO`,
`CAMPANA`, `EMPLEADO`) + `DiscountCode.category` (nullable — los códigos
ya sembrados, como los cupones de bienvenida, quedan "sin categoría"
hasta que alguien la asigne desde la UI). Migración aditiva
(`20260930025655_add_discount_code_category`). Nota importante ya
documentada en el plan: esto es un mecanismo **nuevo y paralelo** a
`ManualDiscountReason.DESCUENTO_EMPLEADO` (un descuento autorizado con
PIN en el momento del cobro) — no se tocó.

**`lib/discounts.ts`**: `getDiscountCodes()` gana `category` en el tipo
de retorno. **`actions/discounts.ts`**: `createDiscountCode` gana
`category` opcional; nueva `updateDiscountCode` (antes solo existía
`toggleDiscountCodeActive`, que se reemplazó por una edición completa —
código, tipo, valor, expiración, categoría e isActive en un solo save,
mismo patrón que `updateIngredient`). `revalidatePath` de ambas apunta a
`/descuentos` en vez de `/clientes/descuentos`.

**`/descuentos`** (nuevo, reemplaza `/clientes/descuentos`, que se
borró junto con sus componentes `discount-code-form.tsx`/
`discount-code-toggle.tsx`): `DiscountCodesWorkspace`
(`components/descuentos/discount-codes-workspace.tsx`, client) con
barra de búsqueda (por código), filtro de estado (activo/inactivo/todos)
y filtro de categoría (las 3 + "todas") — los 3 filtros se aplican en
memoria sobre la lista ya cargada. Tarjetas (`DiscountCodeCard`,
`rounded-2xl`, mismo lenguaje visual que `ProductCard`/`VariantCard`):
código, tipo+valor, badge activo/inactivo, categoría. Clic en una
tarjeta abre `DiscountCodeFormDialog` — un solo diálogo para crear y
editar (mismo patrón de resincronización por `useEffect` cuando `open`
pasa a true que `IngredientFormDialog`, para no repetir el bug de estado
obsoleto ya encontrado dos veces antes en Inventario/Compras).

**Sidebar/barra global**: nueva entrada "Códigos de descuento"
(`/descuentos`, ícono `Tag`) entre Clientes y Reportes. El link
"Códigos de descuento →" se quitó de `/clientes` (Estadísticas se queda
ahí por ahora — se mueve a Reportes en el Frente B). El Dashboard
(`/administracion`) ganó una tarjeta de acceso rápido a Descuentos.

**Verificado con Playwright + Postgres real**: se crearon 3 códigos de
prueba (uno por categoría), se confirmó que los 3 filtros (búsqueda,
estado, categoría) acotan la grilla correctamente por separado; se
editó uno a inactivo y se confirmó que aparece en el filtro
"Inactivos"; se aplicó un código de prueba en el checkout real de
`/pos` (agregar Malteada, "Cobrar" → "Código" → validar) y se confirmó
que el descuento se calculó y mostró igual que antes (`findDiscountCodeByCode`
no se tocó). Los 3 códigos de prueba quedaron desactivados al terminar
(no hay borrado de `DiscountCode`, mismo criterio que antes — tiene
`Sale[]` como relación). `npm run typecheck` limpio.

## Reestructuración de Administración — Frente B: Reportes consolidado con submenú lateral (rama `administracion-dashboard-y-menus`)

Tercer frente del mismo plan grande (ver Frente A para contexto). Las 4
rutas sueltas de Reportes (`/reportes/utilidad`, `/recetas`,
`/inventario`, `/estadisticas`, cada una con su propio `AuthenticatedShell`)
se consolidan en **una sola ruta** `/reportes?view=utilidad|recetas|
inventario|estadisticas|clientes`, con un submenú fijo a la izquierda
(mismo lenguaje visual que `Sidebar` — pastilla activa — pero es
navegación de secciones dentro de una ruta, no tarjetas de selección
como Productos/Inventario). A diferencia de esos dos módulos (que
cargan todo el catálogo de una vez y cambian de vista sin red), cada
reporte es una agregación cara con su propio rango de fechas, así que
**solo se hace fetch del reporte activo**, no los 5 de una vez.

**Estadísticas de Clientes se mudó aquí** como una 5ª vista
("Clientes"): `app/clientes/estadisticas/page.tsx` se borró,
`getCustomerDemographics()` (`lib/customers.ts`, ya existía, autocontenido)
ahora se llama desde `app/reportes/page.tsx`. El link "Estadísticas →"
se quitó de `/clientes`.

**Archivos**: `app/reportes/page.tsx` reescrito por completo — resuelve
`view` de `searchParams` (default `"utilidad"`, valida contra un
`Set` cerrado), calcula qué vistas son visibles según los mismos 3
permisos que ya filtraban la grilla de tarjetas anterior
(`REPORTE_UTILIDAD_VER` → Utilidad+Recetas, `REPORTE_INVENTARIO_VER` →
Inventario, `ESTADISTICAS_GESTIONAR` → Estadísticas+Clientes), redirige a
`/pos` si el empleado no tiene ningún permiso o pide una vista sin
acceso, y solo entonces hace el fetch del reporte activo. Nuevo
`components/reportes/reportes-nav.tsx` (el submenú, server component —
no hace falta `usePathname` en cliente porque `active` ya se resuelve
en el server desde `searchParams`). El JSX de contenido de cada una de
las 4 páginas viejas se volvió un componente reusable
(`components/reportes/{utilidad,recetas,inventario,estadisticas,clientes}-report.tsx`),
sin cambios de lógica, solo extraídos de su antiguo `page.tsx`.

**Bug evitado antes de que pasara**: `DateRangePicker` y
`RecipeReportFilters` (ambos ya existían) reconstruían
`URLSearchParams` desde cero al aplicar un filtro — en las páginas
sueltas de antes no importaba porque no había ningún otro parámetro que
preservar, pero consolidadas en una sola ruta con `?view=`, cambiar de
fecha o de categoría/temperatura habría hecho perder la vista activa
(volver siempre a Utilidad). Los dos componentes ganaron una prop
opcional `view` que se agrega al `URLSearchParams` antes de navegar.

**Verificado con Playwright + Postgres real**: las 5 vistas cargan sus
datos reales (Utilidad con 32 transacciones reales, Clientes con 7
clientes reales — mismos números que mostraba `/clientes/estadisticas`
antes de moverse); cambiar de vista por el submenú funciona; cambiar el
rango de fechas en Estadísticas y el filtro de temperatura en Recetas
**preservan** `view=` en la URL (no vuelven a Utilidad). `npm run
typecheck` limpio, sin errores de consola.

## Reestructuración de Administración — Frente D: Promociones con aplicación automática en el POS (rama `administracion-dashboard-y-menus`)

Último y más grande de los 4 frentes del plan (ver Frente A para contexto
completo). Nuevo módulo **Promociones** (`/promociones`): Paquetes precio
reducido (revive `Combo`/`ComboItem`, que existían en el schema desde
antes sin implementarse), 2x1 y Día temático (modelo `Promotion` nuevo) —
las 3 se **detectan y aplican solas en el POS**, no son solo un catálogo
que el cajero activa a mano (decisión confirmada con el usuario antes de
planear).

### D1 — Schema

`Combo` ganó `daysOfWeek Int[]`/`startTime`/`endTime` (mismo shape en
los 3: vacío/null = siempre). Nuevo enum `PromotionCategory`
(`DOS_POR_UNO`/`DIA_TEMATICO`) + modelos `Promotion`/`PromotionVariant`
(ver schema para el detalle completo, documentado también en el plan
original de esta reestructuración). Nuevo permiso `PROMOCION_GESTIONAR`
(agregado a `gerentePermissionsPropios` en `prisma/seed.ts`, mismo nivel
que `DESCUENTO_CODIGO_CREAR` — GERENTE lo tiene a nivel de permiso
aunque hoy solo ADMINISTRADOR llega a la página). Migración aditiva
(`20261001015227_add_promotions_module`), seed re-corrido para sincronizar
`RolePermission`.

### D2 — CRUD (`lib/promotions.ts`, `actions/promotions.ts`, `/promociones`)

Mismo patrón que Descuentos (Frente C): `PromocionesWorkspace` con
búsqueda + filtro activo/inactivo + filtro de categoría (Paquetes/2x1/Día
temático), tarjetas `rounded-2xl`. Un combo/promoción no se puede borrar
(`Combo`/`Promotion` tienen `SaleItem[]`/referencias históricas), solo
desactivar — mismo criterio que `DiscountCode`. 3 botones de creación
("+ Paquete"/"+ 2x1"/"+ Día temático") en vez de un selector de categoría
dentro del formulario, porque cada categoría pide campos distintos.
Nuevo `components/promociones/`: `days-of-week-picker.tsx` (toggle de 7
días, vacío = "todos"), `combo-items-editor.tsx` (líneas producto+cantidad,
mismo patrón que `RecipeLinesEditor`), `variant-multi-picker.tsx`
(checkboxes para elegir qué productos califican), `combo-form-dialog.tsx`/
`promotion-form-dialog.tsx` (crear/editar en un solo diálogo, resync por
`useEffect` igual que `IngredientFormDialog`).

**Bug real encontrado durante la verificación**: dos variantes del mismo
producto pueden compartir nombre y diferir solo en temperatura (ej.
"Americano Chico" Caliente vs. Frío) — el selector de variantes era
ambiguo sin mostrarla. `lib/promotions.ts` ahora arma
`"{nombre} — {temperatura}"` cuando aplica (`variantDisplayName`),
usado en `getVariantOptions`/`getCombos`/`getPromotions` por igual.

### D3 — Aplicación automática en `actions/pos.ts` (la parte de más riesgo)

Nueva `applyPromotions(tx, saleItemsData, now)`, llamada al final de
`resolveSaleItems` (después de resolver las líneas normales, antes de
devolver el subtotal) — afecta por igual a `createSale`, `openTab`,
`addItemsToTab` y `closeTab` (última ronda), que ya comparten
`resolveSaleItems`. `isPromotionActiveNow(daysOfWeek, startTime, endTime,
now)` evalúa día de la semana + minutos-desde-medianoche, sin manejo de
zona horaria especial (hora del servidor).

**Orden de precedencia, cada línea recibe como máximo una promoción**:
Paquetes primero (match exacto `productVariantId`+`quantity` contra
`ComboItem[]`, nunca se parte una línea — alcance explícito; combos
activos ordenados por mayor descuento primero; reparto del precio del
combo proporcional al precio normal de cada línea, el último renglón
absorbe el redondeo para que la suma sea exacta), luego 2x1
(`lineTotal = unitPrice × ceil(quantity/2)`), luego Día temático
(`computeDiscount` existente, aplicado por línea, con clamp a 0 por si
un descuento mal configurado superara el precio). `SaleItem.comboId`
(ya existía en el schema) se persiste para Paquetes.

**Bug real encontrado y corregido en la propia verificación — importante**:
la primera versión descalificaba cualquier línea con **algún**
modificador, literal del plan ("un renglón modificado no califica"). Pero
"Tipo de leche" con su opción base ("Entera", `priceDelta=0`, sin
sustituir ingrediente) se preselecciona automáticamente en casi toda
bebida con leche — con la regla literal, un Latte **nunca** podría
calificar para nada, ni pidiéndolo tal cual, lo cual contradice el propio
pedido original del usuario ("Jueves de Latte el segundo al 50%" es su
ejemplo textual de Día temático). Se corrigió: una línea descalifica solo
si tiene un modificador con `priceDelta != 0` (un cambio real de precio/
receta), no por tener seleccionada la opción base gratuita por default.

**Bug real encontrado y corregido — el checkout del POS no sabía de
promociones**: `components/pos/cart-store.ts` calcula el subtotal
mostrado en el carrito sumando `quantity × unitBasePrice` del lado del
cliente — nunca llamaba al servidor, así que Paquetes/2x1/Día temático
nunca se reflejaban en el total que veía el cajero ni en el monto que
capturaba como pago, y `createSale` rechaza la venta si el pago no
coincide EXACTO con el total real. Se agregó `previewSaleTotal`
(`actions/pos.ts`, de solo lectura — llama a `resolveSaleItems` con el
cliente de Prisma normal, sin transacción, porque esa función nunca
escribe) y `checkout-form.tsx` ahora lo consulta cada vez que cambia el
carrito, mostrando el total server-verificado en vez del cálculo naive
(con un estado "Calculando total..." que deshabilita "Confirmar venta"
hasta tener el valor real). La vista previa del descuento de código/
manual también se corrigió para calcularse sobre el subtotal
"descontable" (sin las líneas ya promocionadas), no el subtotal completo
— si no, el cajero vería un descuento más generoso del que el servidor
en realidad aplica.

**Regla de "no apilar" (mutua exclusión por línea) con DiscountCode/
ManualDiscount**: `resolveSaleItems` ahora regresa también
`discountableSubtotal` (la suma de `lineTotal` de las líneas que NO
recibieron una promoción automática) — `createSale` calcula el
descuento de código/manual sobre esa base, no sobre el subtotal
completo. Para `closeTab` (cuenta abierta con varias rondas ya
persistidas), no hace falta una columna nueva: nueva
`computeDiscountableSubtotal(tx, saleId)` re-deriva qué `SaleItem`s ya
persistidos recibieron una promoción sin necesitar un flag propio — un
`SaleItem` con `comboId` seteado, o cuyo `lineTotal` ya no es
`unitPrice × quantity` (la única forma en que eso pasa para una línea sin
modificadores que sumen precio), ya fue tocado por una promoción.

**Verificado con Playwright + Postgres real** (5 escenarios, cada uno
confirmado tanto en el total mostrado en el checkout como en el
`SaleItem` persistido): Paquete activo (Americano Chico + Macaron, $45 →
$40, `comboId` seteado en ambas líneas, reparto 24/16 proporcional al
precio normal 27/18); 2x1 activo (Espresso Doble ×3 → se cobran 2,
$93 → $62); Día temático activo (Cortado Sencillo con leche "Entera" por
default, 20% off, $32 → $25.60, confirmando que el modificador gratis no
descalifica); 2x1 **fuera** de su día (`daysOfWeek` sin hoy) → precio
normal sin cambios; combinación 2x1 + código de descuento 10% en el
mismo carrito (Espresso Doble ×2 promocionado + Americano sin promoción)
→ el código **solo** descontó sobre la línea sin promoción ($55.30, no
$52.20 que hubiera salido si se apilara). Las promociones/combos/código
de prueba quedaron desactivados al terminar (no hay borrado, mismo
criterio que `DiscountCode`) — las 5 ventas de prueba quedaron
registradas en la base de datos local (no existe cancelar/borrar venta
todavía, ver simplificaciones abajo), visibles en Reportes con el
prefijo "QA" en sus líneas.

### Simplificaciones de alcance de este frente (documentadas también en el plan original)

- Sin manejo de zona horaria especial para día/hora de promociones — hora
  del servidor, igual que el resto del sistema.
- Paquetes: match exacto de línea completa (`productVariantId`+`quantity`
  idénticos a un `ComboItem`) — una línea con modificadores/extras nunca
  califica, y no se "parte" una línea más grande de lo que el combo pide
  (ej. un combo que pide 1 café no se arma a partir de una línea de 2
  cafés) — extensión posible a futuro, no bloqueante hoy.
- Una línea califica para como máximo una promoción automática (sin
  combinarlas entre sí).
- Paquetes/2x1/Día temático se resuelven **por ronda** — una cuenta
  abierta (Mesa) con varias rondas no combina líneas de rondas distintas
  para armar un paquete (cada ronda llama a `resolveSaleItems` por
  separado, igual que ya pasa con recetas/consumo de inventario).
- `updateTabItemQuantity`/`removeTabItem` (ajustar/quitar un producto ya
  registrado en una cuenta abierta) no re-evalúan promociones — ajustan
  el `lineTotal` persistido directamente vía `unitPrice × quantity` nueva,
  sin pasar por `applyPromotions`. Si la línea ajustada ya tenía una
  promoción (ej. un paquete), el ajuste la ignora. No es un caso nuevo:
  es la misma limitación que ya existía (sin alcance) para `comboId`
  desde que el campo se agregó al schema, nunca implementado hasta este
  frente. Vale la pena resolverlo si el negocio ajusta cantidades de
  líneas promocionadas con frecuencia.
- Sin UI para que el cajero vea/entienda **por qué** un precio bajó en el
  carrito antes de cobrar (sí ve el total correcto, ver bug de
  `previewSaleTotal` arriba) — no hay un badge "2x1 aplicado" junto a la
  línea. El ticket final tampoco lo explica hoy. Vale la pena preguntarle
  al usuario si hace falta antes de darlo por definitivo.
- Sigue sin existir cancelar/anular una venta ya completada
  (`VENTA_CANCELAR` es un permiso reservado, sin acción implementada,
  documentado desde antes de este frente) — las ventas de prueba de la
  verificación de este frente quedaron en la base de datos real.

## Lealtad por puntos + unidad de negocio (ramas `unidad-negocio-fotos`, `lealtad-puntos`)

Reemplaza los sellos. **Los sellos quedan en el código solo como legado**
(`LoyaltyCard.stamps`, `LoyaltyTier.minLifetimeStamps`, `Branch.loyaltyStampsPerReward`):
nada los lee; se pueden quitar en una migración posterior.

- **Unidad de negocio**: `ProductCategory.businessUnit` (CAFE / PET_SHOP), se
  elige en la categoría raíz y la heredan sus subcategorías.
- **Puntos** (`lib/loyalty-points.ts`): por cada $100 cobrados (después de
  descuentos, sin propina) en cada negocio. El descuento del ticket se le
  carga solo a las líneas a las que aplicó (`netByUnit`). Siempre se llevan
  tres saldos (CAFE, PET_SHOP, GLOBAL); el modo solo decide cuáles se usan.
  `LoyaltyPointsEntry` es la bitácora y siempre suma el saldo.
- **Niveles** por programa. Las recompensas de una vez (cupón de %, producto
  gratis) se dan al **cruzar** el umbral con los puntos de una compra, una vez
  por ciclo — nunca por puntos que ya se tenían (conversión, cambios de
  configuración). El descuento permanente es un solo cupón reusable por
  cliente y programa, derivado del nivel actual (`syncPermanentDiscounts`).
- **Reinicio**: al llegar al nivel más alto, los puntos vuelven a 0 con el
  excedente. El nivel más alto no puede ser descuento permanente con reinicio.
- **Anular**: quita los puntos, deshace reinicios que ya no alcanzan y retira
  cupones sin usar de niveles que se dejaron de alcanzar. Un cupón usado se
  respeta y su nivel cuenta como entregado en ese ciclo (no se "cultiva").
- **Concurrencia**: candado de fila del cliente (`FOR NO KEY UPDATE`) primero
  en cada venta/anulación; candado de aviso compartido al dar/quitar puntos y
  exclusivo al guardar ajustes de lealtad.
- **Cupones con alcance** (`DiscountCode.businessUnit` / `productVariantId`):
  el monto lo calcula siempre el servidor (`previewDiscountCode`). El cupón de
  producto gratis se guarda como "$0" para que una versión anterior nunca lo
  lea como 100% de la cuenta.
- **Ticket y diálogo de venta**: puntos ganados, saldo y nivel por programa.
- **Fotos propias**: `lib/uploads.ts`, en la carpeta `UPLOAD_DIR`. Histórico
  (Mac): `~/.coffee-pos-data/uploads`, respaldadas con la base por
  `~/.coffee-pos-scripts/backup-db.sh`.

### Desplegar (en este orden) — histórico

> **Histórico (Mac con pm2).** No seguir estos pasos: producción corre en
> Windows y publica sola al hacer merge. Ver "Producción en Windows", arriba.

1. Respaldo: `~/.coffee-pos-scripts/backup-db.sh`.
2. `npx prisma migrate deploy` — solo agrega columnas/tablas; la versión
   anterior sigue cobrando con la base migrada. Usa `lock_timeout` de 10 s:
   si falla por una venta en curso, `npx prisma migrate resolve --rolled-back
   20261125100000_loyalty_points` y repetir.
3. `npx prisma generate && npm run build`, luego `pm2 restart coffee-pos`.
   **Nunca compilar una rama en esta carpeta fuera de un despliegue**: pm2
   sirve desde aquí y `next build` borra `.next` al empezar.
4. Configurar tasas y niveles en Configuración → Lealtad.
5. `npm run loyalty:convert` — recalcula los puntos desde el historial;
   idempotente por venta, se puede repetir.

## Mascotas, alergias y cupones de cumpleaños (rama `mascotas`)

CRM-01, CRM-02 y la parte de cumpleaños de CRM-05 del POS híbrido.

- **Mascotas** (`Pet`, `actions/pets.ts`): un cliente tiene varias; nombre,
  especie, raza, peso, cumpleaños (`@db.Date`), foto (almacenamiento propio),
  alergias y notas. Se editan en `/clientes/[id]` y desde caja (botón
  "Mascotas" junto al cliente elegido), con el permiso `CLIENTE_CONFIGURAR`
  (el mismo de dar de alta un cliente en el POS).
- **Alergias** (`lib/allergens.ts`): `Pet.allergies` contra
  `Product.allergenTags` (se capturan en el formulario del producto). Se
  comparan sin acentos ni mayúsculas; no hay sinónimos, por eso los campos
  sugieren las palabras ya usadas. Caja solo **avisa** (alerta ámbar y la
  línea marcada), no bloquea: el producto puede ser para otra mascota.
  Revisa el carrito y lo ya registrado en una cuenta abierta.
- **Cupones de cumpleaños** (`lib/birthdays.ts`): el cliente recibe un % en
  Cafetería y cada mascota un % en Pet Shop (a nombre del dueño); Configuración
  → Lealtad → "Cupones de cumpleaños" (apagados por defecto). Valen desde el
  día del cumpleaños durante N días. `instrumentation.ts` los revisa al
  arrancar el servidor y cada hora; si la Mac estuvo apagada, se entregan al
  volver mientras sigan vigentes, con el mismo vencimiento. `BirthdayGrant`
  (único por festejado y año) evita duplicados.
  - **Anti-abuso**: solo cuenta una fecha registrada con la anticipación que
    elige el gerente (`Branch.birthdayLeadDays`, 30 días por defecto; 0 =
    antes del día mismo) (`birthDateSetAt` en `Customer` y `Pet`; toda
    captura o cambio lo llena, null solo para fechas previas a la migración).
    Los cupones de mascota por cliente y año no pasan del número de mascotas
    con fecha, contando los de mascotas ya borradas. Tampoco hay cupón el
    mismo año en que nació. Riesgo que queda: alguien con permiso de clientes
    puede inventar mascotas y esperar esos días; se ve en Clientes → Cumpleaños.
- **Clientes → Cumpleaños** (`/clientes/cumpleanos`): próximos 30 días, con
  el cupón y un link de WhatsApp (`wa.me`) con el mensaje y el código. Es el
  paso manual hasta conectar WhatsApp Business.

### Desplegar — histórico

> **Histórico (Mac con pm2).** No seguir estos pasos: producción corre en
> Windows y publica sola al hacer merge. Ver "Producción en Windows", arriba.

1. Respaldo: `~/.coffee-pos-scripts/backup-db.sh`.
2. `npx prisma migrate deploy` (`20261126100000_pets_birthdays`, solo agrega).
3. `npx prisma generate && npm run build`, luego `pm2 restart coffee-pos`.
4. Activar los % en Configuración → Lealtad → "Cupones de cumpleaños" y
   capturar lo que contiene cada producto de Pet Shop (pollo, res…).

## Recordatorios por WhatsApp (rama `recordatorios`)

Recordatorios de resurtido del POS híbrido, más un "te extrañamos" para la
cafetería. Como todavía no hay WhatsApp Business API, **no se mandan
solos**: Clientes → Recordatorios (`/clientes/recordatorios`, solo admin)
los lista con el mensaje armado y un link `wa.me`; quien atiende lo manda
con un clic.

- **Cafetería · Te extrañamos**: cliente con N días (30 por defecto) sin
  una venta cobrada con algo de Cafetería (paquetes/combos cuentan como
  Cafetería; comprar en Pet Shop no cuenta como visita).
- **Pet Shop · Resurtido**: N días (30) después de comprar un producto de
  Pet Shop. Como no se vende alimento, es un mensaje general para todos los
  productos; cada producto puede tener sus propios días y mensaje al
  editarlo en Productos (`Product.reminderDays`/`reminderMessage`; días 0 =
  nunca, ej. accesorios). Un solo WhatsApp por cliente: los productos con el
  mensaje general van juntos, y cada uno con mensaje propio agrega el suyo.
- Marcadores: `{cliente}` (nombre de pila), `{negocio}`, y en Pet Shop
  `{productos}` y `{mascota}` (sus mascotas, o "tu mascota").
- Configuración → Recordatorios: días (0 = apagado) y mensajes. Un mensaje
  igual al de por defecto se guarda como null (sigue al default del código,
  `lib/settings-shared.ts`).
- **Sin repetir**: "Enviar por WhatsApp" u "Omitir" crea un
  `CustomerReminder` (Pet Shop: uno por producto). Solo vuelve a salir
  cuando el cliente compra otra vez y pasan de nuevo los N días.
- Se calcula al abrir la pantalla (`lib/reminders.ts`, dos consultas SQL
  agrupadas); no hay tarea de fondo. El Dashboard de Administración muestra
  cuántos hay pendientes.
- Pruebas: `e2e/recordatorios.spec.ts` (motor + pantalla + producto).

### Desplegar — histórico

> **Histórico (Mac con pm2).** No seguir estos pasos: producción corre en
> Windows y publica sola al hacer merge. Ver "Producción en Windows", arriba.

1. Respaldo: `~/.coffee-pos-scripts/backup-db.sh`.
2. `npx prisma migrate deploy` (`20261127100000_customer_reminders`, solo agrega).
3. `npx prisma generate && npm run build`, luego `pm2 restart coffee-pos`.
4. Al abrir Clientes → Recordatorios por primera vez saldrán de una vez
   todos los clientes que ya llevan 30+ días sin venir: mandar u omitir.



Fases 1, 2, 3 y 4 están cerradas, más los ajustes "Cambios Punto de Venta",
"Reskin visual del POS", el menú real de LAPSO, "Mejoras avanzadas de
POS", el "Módulo Productos" y "Productos + POS 2". Lo que sigue:

1. **Fase 5 (Multi-sucursal)** — la única fase que queda del roadmap
   original. Quitar el `DEFAULT_BRANCH_ID` fijo, UI de selección/gestión
   de sucursales, reportes consolidados (`REPORTE_CONSOLIDADO_VER`). Es
   más arquitectónica que las anteriores — toca código de todos los
   módulos ya construidos en vez de agregar uno nuevo.
2. Resolver las simplificaciones documentadas en
   `docs/pos-module.md` (impuestos, pagos divididos en la UI, cancelación
   de venta) según prioridad de negocio.
3. **Recetas reales para Té/Tisanas/Bocadillos/Postres/Smoothie** del menú
   de LAPSO — hoy se venden sin descuento de inventario porque no había
   costo de insumo real para dársela. En cuanto el negocio dé el costo de
   té/hierbas/harinas/etc., completar `prisma/seed-lapso.ts` (o editar
   directo desde `/recetas`) con recetas reales.
4. **Costo real de las leches alternativas** (Light/Deslactosada/
   Deslactosada Light/Soya) — hoy son estimaciones (ver
   `prisma/seed-lapso.ts`), ajustar en `/compras/proveedores` en cuanto se
   tenga el precio real por litro de cada una.
5. Simplificaciones deliberadas de Administración/Recetas/Compras/
   Transferencias/Reportes/Clientes/Cambios Punto de Venta/Reskin del
   POS/Menú de LAPSO/Mejoras avanzadas de POS/Módulo Productos
   documentadas arriba (`EmployeePermissionOverride`, ingredientes
   compuestos nuevos, alertas de caducidad, cancelar orden,
   `ReorderPoint`, ordenar en `purchaseUnit` real, revertir una
   transferencia en tránsito, costo histórico por fecha, gráficas,
   fulfillment de premio de lealtad, gestión de niveles, borrar
   `ModifierOption`/`VariantModifierGroup` desde la UI, upload real de
   imágenes, descripciones de producto, avatar de empleado, escaneo de QR
   por cámara, UI de admin para categorías/subcategorías, costo real de
   los vasos por tamaño) — atender si el negocio los necesita.
6. Si se decide adoptar Supabase Auth más adelante: reemplazar
   `lib/password.ts`/`lib/session.ts` por la integración real, el modelo de
   datos ya está listo para ese cambio sin migraciones.
7. Mergear los PRs pendientes (`pos-reskin-purrcoffee`/menú de LAPSO,
   `pos-mejoras-avanzadas`, `modulo-productos`, `productos-pos-mejoras-2`,
   `cuentas-abiertas-editar-items`, `tarjeta-lealtad-publica`) a `main`
   si no se han mergeado ya.
7.1. **Cuando el negocio tenga las cuentas**, conectar lo que quedó
   listo para eso: WhatsApp Business API (reemplazar el link `wa.me`
   manual por envío automático al crear el cliente), Apple Developer
   Program + certificado Pass Type ID (generar un `.pkpass` real que
   enlace a la misma info de `/lealtad/[code]`), Google Wallet Console
   (mismo caso). Ver sección "Tarjeta de lealtad pública" para el
   detalle de qué falta de cada uno.
8. Cancelar una cuenta de Mesa abierta (hoy solo se puede cobrar o dejarla
   abierta indefinidamente — no hay forma de cancelarla si el cliente se
   va sin pagar), y decidir si vale la pena permitir transferir items
   entre cuentas/mesas (fuera de alcance de "Productos + POS 2").

## Dirección pública: patadeperro.club (rama `direccion-publica`)

La tarjeta de lealtad que se manda por WhatsApp apuntaba a la IP de la red del
café (`http://192.168.x.x:3000/lealtad/…`): fuera de esa WiFi no abría. Ahora
se publica en internet con **Cloudflare Tunnel**, sin abrir puertos del router:

- `server.js` abre un **segundo puerto solo en 127.0.0.1** (`PUBLIC_PORT`,
  3001 en producción) al que se conecta `cloudflared`. Ahí solo pasan GET/HEAD
  a `/lealtad/<código>`, `/media/<uuid>.webp`, `/_next/static/…` e
  `/icon.svg`; todo lo demás (POS, administración, APIs, Server Actions,
  cualquier POST) da 404 aunque cambien el Host o el túnel quede mal
  configurado. La red del café sigue por el puerto 3000 igual que antes.
  La IP del visitante sale de `CF-Connecting-IP`.
- Los links de WhatsApp usan `publicOrigin()` (`lib/utils.ts`):
  `NEXT_PUBLIC_SITE_URL` del `.env` (se fija **al compilar**; cambiarlo pide
  `npm run build`) o, si no está, el origen de la red local como antes.
- Cuando exista la tienda en línea, sus rutas se agregan a `PUBLIC_PATHS` en
  `server.js` (o se sirve aparte); lo demás sigue cerrado.
- **Ajustes privados**: `app/layout.tsx` manda todos los ajustes de
  Configuración al navegador (contexto de React), incluidas la contraseña del
  wifi, el RFC y los límites de PIN. La puerta pública marca sus peticiones
  con `x-puerta-publica: 1` (y la red del café borra ese header), y entonces
  el layout manda solo `publicSettings()` (`lib/public-gate.ts`): nombre,
  contacto, zona horaria y logo. Se detectó el día siguiente de publicar el
  dominio; el túnel se apagó hasta desplegar la corrección.
- Prueba: `e2e/puerta-publica.spec.ts` (la tarjeta carga completa por la
  puerta pública; POS, administración, APIs, `..` y POST dan 404).

Histórico (Mac; en Windows el túnel es la tarea `PataDePerro-Tunel`):
`.env` con `PUBLIC_PORT=3001` y
`NEXT_PUBLIC_SITE_URL=https://patadeperro.club`; el túnel (`cloudflared`,
Homebrew) corre como servicio y manda `patadeperro.club` → `http://127.0.0.1:3001`.
El dominio se compró en Squarespace; sus DNS se manejan en Cloudflare
conservando los registros del correo de Google (MX, SPF, DKIM).

## Registro en línea (rama `registro-web`)

`patadeperro.club/registro` (la portada `/` redirige ahí): el cliente se da de
alta solo desde su celular con nombre, teléfono y contraseña, el
consentimiento de WhatsApp (opcional, `Customer.whatsappOptInAt`, lo pide Meta
para la API) y el aviso de privacidad (obligatorio, `privacyAcceptedAt`). Ya
con la cuenta creada agrega a sus mascotas (perro o gato, nombre, cumpleaños;
`POST /api/cuenta/mascotas`, máximo 5). Los pasos y la portada, en
`docs/tienda-proximamente.md`. El cumpleaños del cliente y las alergias ya no
se piden en línea: se capturan en Clientes.

- **Marca**: Administración → Sitio web (`publicSiteName`, por defecto
  "Pata de Perro"; `publicLogoUrl`; `webSignupEnabled` cierra el registro).
  Registro, tarjeta y aviso usan `components/publico/public-shell.tsx`.
- **Envío**: `POST /api/registro` (ruta, no Server Action) →
  `lib/public-signup.ts`: valida todo, campo trampa contra bots, límite de 20
  registros por IP y 300 en total por hora (en memoria). Los errores de captura
  no gastan cupo.
- **Cupón de bienvenida inactivo:** se activa con la primera compra del
  cliente (`docs/cupones-tienda.md`). Confirmar el teléfono en el POS (aviso
  "Se registró en línea" → `confirmWebCustomer`) ya no lo activa.
- **Teléfono repetido**: aviso genérico, sin decir de quién es ("entra a
  tu cuenta o escríbenos por WhatsApp"). En el POS, cualquier cliente elegido con teléfono y tarjeta tiene
  "Enviar tarjeta por WhatsApp" (antes solo el recién creado). Los mensajes
  usan el nombre del sitio público. Las tarjetas viejas sin código
  (`LoyaltyCard.code` null, de antes de que existiera) recibieron uno en la
  migración `20261208100000_loyalty_card_codes`.
- **Puerta pública** (`server.js`): GET a `/registro` y `/privacidad`; el
  único POST es `/api/registro` con JSON; cualquier petición con header
  `Next-Action` se rechaza (las Server Actions se eligen por ese header, no
  por la ruta: sin esto, un POST a una ruta pública podría ejecutar acciones
  internas). Las mismas rutas se agregaron al túnel
  (hoy `C:\PataDePerro\tunel\config.yml`; antes, en la Mac,
  `~/.cloudflared/config.yml`).
- **Aviso de privacidad** (`/privacidad`): borrador con los datos de
  Configuración (razón social o nombre del sitio, dirección, teléfono; nunca
  el RFC). El negocio debe revisarlo con su contador o abogado.
- Pruebas: `e2e/registro-web.spec.ts` y `e2e/puerta-publica.spec.ts`.

## Tienda en línea (rama `tienda-en-linea`)

`patadeperro.club` (la portada `/` → `/tienda`; si la tienda está cerrada,
`/tienda` manda al registro). v1 decidida con el usuario (dic 2026): **solo
Pet Shop de reventa**, **recoger en tienda o envío local**, **pago al
recoger/entregar** (sin pasarela). Corría en la Mac; hoy, en Windows.

- **Catálogo** (`lib/online-store.ts`): productos `REVENTA_DIRECTA` de
  categorías `PET_SHOP`, activos en la sucursal, con `Product.showOnline` y
  variantes con inventario propio y precio > 0. Disponible = existencias −
  **apartado** (piezas de pedidos `NUEVO`/`LISTO`). En Productos → Pet Shop,
  cada producto tiene "Mostrar en la tienda en línea" y su descripción.
- **Páginas públicas**: `/tienda` (búsqueda + categorías), `/tienda/producto/<id>`,
  `/tienda/carrito` (carrito en el navegador, `components/publico/store-cart.ts`;
  precios y existencias de `GET /api/tienda/carrito`) y `/tienda/pedido/<token>`
  (estado del pedido; el token no se adivina).
- **Pedido** (`POST /api/tienda/pedido` → `placeOnlineOrder`): revalida todo,
  transacción `Serializable` (la última pieza no se vende dos veces), límite
  por IP y total, campo trampa. Cliente: el del teléfono si existe (sin
  modificarlo) o uno nuevo `WEB` con tarjeta y cupón por activar, igual que
  el registro. Folio `PDP-#####`.
- **Envío**: Administración → Sitio web → Tienda en línea (abrir/cerrar,
  recoger/envío, costo, gratis desde, zona). El envío entra a la venta como
  el producto "Envío a domicilio" (`tienda-envio-*`, sin receta, categoría
  "Envíos" de Pet Shop; su precio se sincroniza al guardar la tarifa).
- **Equipo** (`/pedidos`, cualquiera con `VENTA_REALIZAR`): por atender /
  entregados / cancelados; marcar listo, avisar por WhatsApp (`wa.me` con el
  link del pedido), **Cobrar en caja** (`/pos?pedido=<id>` carga la comanda,
  tipo, cliente y domicilio; `createSale({ onlineOrderId })` lo marca
  `ENTREGADO` en la misma transacción) y cancelar con motivo (lo ve el
  cliente). El POS consulta cada 30 s y avisa de pedidos nuevos (botón
  "Pedidos" con contador). Anular la venta cancela el pedido.
- **Puerta pública** (`server.js`): GET a las rutas de `/tienda` y
  `/api/tienda/carrito`; POST solo `/api/tienda/pedido` (y `/api/registro`).
  `/pedidos` no se ve desde internet. Mismas rutas en el túnel.
- **Fuera de v1**: pago en línea (se hizo después con Clip,
  `docs/pago-en-linea.md`), paqueterías, bebidas, avisos automáticos por WhatsApp (falta la API).
- **Fotos y descripción** (rama `fotos-descripcion`): galería de hasta 8
  fotos por producto (`Product.imageUrl` = principal, la del POS;
  `Product.imageUrls` = las demás; `normalizeProductPhotos`). Se suben varias
  a la vez con `components/ui/multi-image-upload.tsx`, en el alta del producto
  y en la ficha de Pet Shop ("Fotos y tienda en línea", junto con la
  descripción). El formulario de la variante ya no toca la foto de los
  productos de Pet Shop. La página del producto en la tienda muestra la
  galería con miniaturas.
- **Alta de reventa más corta**: "Una sola presentación" (por defecto) pide
  solo precio; la variante "Única" se crea sola. "Varias" muestra las
  variantes como antes. En Pet Shop, cada presentación lleva **Existencias
  iniciales** (y caducidad si se marca **Comestible** en el alta): se
  registran en la misma transacción con `addPetStockEntry` (lib/pet-stock.ts,
  la misma entrada que "Agregar existencias" de la variante).
- **Eliminar producto** (`deleteProduct`, actions/recipes.ts): borra de
  verdad producto, variantes, recetas, modificadores y —en Pet Shop— su
  artículo de inventario con entradas/lotes. Si alguna llave foránea lo
  impide (ventas, pedidos en línea, combos, promociones, compras, conteos…)
  se archiva (`isActive=false`, `showOnline=false`); "Reactivar producto"
  con `setProductActive`. El producto de envíos de la tienda está protegido.
  El alta tiene "← Productos" y "Cancelar".
- Pruebas: `e2e/tienda.spec.ts`, `e2e/fotos-producto.spec.ts`, `e2e/borrar-producto.spec.ts`.

## WhatsApp automático — Cloud API de Meta (rama `whatsapp-api`)

Los avisos que antes eran solo links `wa.me` ahora salen solos cuando la
API de WhatsApp de Meta está conectada en **Configuración → WhatsApp**.
Sin conexión todo sigue como antes (links manuales).

- **Modelo**: `WhatsAppConfig` (una fila por sucursal: interruptor, Phone
  Number ID, WABA ID, token, App Secret, verify token, qué avisos, hora
  diaria) y `WhatsAppMessage` (bandeja: tipo, `dedupeKey` único, plantilla,
  variables, texto, estado PENDIENTE/ENVIADO/ENTREGADO/LEIDO/FALLIDO,
  `waMessageId`, error, reintentos). `Branch.whatsappPhone` = número al que
  escriben los clientes ("Escríbenos" de la tienda). Migración
  `20261211100000_whatsapp_api`.
- **Credenciales**: nunca entran a `BusinessSettings` (que va al
  navegador); la pantalla solo recibe "guardado, termina en …1234". Los
  ajustes públicos del layout solo llevan `whatsappAutoCards/Orders`
  (booleanos) y `whatsappPhone`. Prueba e2e revisa que el token no aparezca
  en el HTML.
- **Envío** (`lib/whatsapp.ts`): `queueWhatsApp` registra y manda con
  plantilla (`POST graph.facebook.com/v23.0/{phoneNumberId}/messages`).
  Errores pasajeros (429, 5xx, red, 131000/131016/131048/131056/130429)
  quedan PENDIENTE y se reintentan a 1/5/15/60 min; los definitivos
  (131026 sin WhatsApp, 132001 plantilla no aprobada, 190 token) quedan
  FALLIDO con el motivo en español y botón "Mandar a mano".
  `WHATSAPP_API_BASE` cambia el host (las pruebas usan un simulador).
- **Qué sale** (`lib/whatsapp-notify.ts`):
  - Pedidos en línea: recibido (con `after()` en `/api/tienda/pedido`),
    listo/en camino y cancelado (en las acciones de `/pedidos`). La tarjeta
    del pedido muestra el estado; si ya salió, el botón manual pasa a
    "Escribirle por WhatsApp".
  - Tarjeta (y su cupón, al activarse con la primera compra): al crear un cliente que **aceptó
    WhatsApp** (casilla nueva en Clientes y en el alta rápida del POS) y al
    confirmar en caja un registro web con permiso. "Enviar tarjeta por
    WhatsApp" (`components/clientes/send-card-whatsapp.tsx`) la manda
    directo con la API, o abre el link si no está conectada o falla.
  - Diario (`runDailyWhatsApp`, desde la hora configurada hasta las 20 h,
    una vez al día — `lastDailyRunKey`): recordatorios de recompra y "te
    extrañamos" (los registra como `CustomerReminder` ENVIADO) y
    felicitaciones con cupón de cumpleaños. **Solo a clientes con
    `whatsappOptInAt`** (marketing). Tope 150 por corrida. Botón "Revisar
    recordatorios y cumpleaños ahora" en Configuración.
- **Tarea de fondo**: `lib/whatsapp-scheduler.ts` cada minuto (reintentos +
  envío diario), desde `instrumentation.ts`. `WHATSAPP_SCHEDULER=off` la
  apaga (las pruebas lo hacen).
- **Webhook** `app/api/whatsapp/webhook`: GET verifica con el verify token;
  POST exige firma `X-Hub-Signature-256` con el App Secret y actualiza
  entregado/leído/falló (solo avanza). Está en la puerta pública
  (`server.js`) y **hay que agregar `api/whatsapp/webhook` al ingress del
  túnel** (hoy `C:\PataDePerro\tunel\config.yml`; antes, en la Mac,
  `~/.cloudflared/config.yml`).
- **Plantillas** (`lib/whatsapp-templates.ts`): nombres, categoría, texto y
  ejemplos para darlas de alta en Meta, idioma es_MX; la pantalla de
  Configuración las muestra para copiarlas. La prueba de conexión usa
  `hello_world` (en_US), que Meta crea en toda cuenta.
- Pruebas: `e2e/whatsapp.spec.ts` (simulador de la API en `PORT+97`).

Pendiente del lado del negocio: portafolio de Meta Business, número
358 102 1003 en la Cloud API (coexistencia con la app), verificación del
negocio, token permanente de usuario del sistema, App Secret, plantillas
aprobadas y suscribir el webhook (campo `messages`). Actualizar el aviso de
privacidad para mencionar a Meta/WhatsApp como encargado.

## Tarjeta en la pantalla de inicio (rama `tarjeta-pantalla-inicio`)

La alternativa gratis a Apple/Google Wallet: la tarjeta `/lealtad/[code]` se
puede "Agregar a pantalla de inicio" en iPhone y Android y queda como una
app (ícono propio, sin barra del navegador, abre directo en el QR).

- **Manifiesto por tarjeta** `app/lealtad/[code]/manifest.webmanifest`:
  `start_url`/`scope`/`id` = `/lealtad/<código>`, nombre del sitio público y
  color de la marca (Apariencia). Nada de Configuración ni del cliente.
  404 si la tarjeta no existe.
- **Ícono** `app/lealtad/icono/[size]` (180/192/512, PNG, `lib/card-app.ts`):
  el logo del sitio público si está subido a `/media/`, si no una huella sobre
  el color de la marca. No descarga logos externos (https://).
- **Service worker** `app/lealtad/sw.js` (scope `/lealtad/`): red primero y,
  sin señal, la última copia de la tarjeta (más su CSS e imágenes de
  `/media/`), para mostrar el QR en caja sin datos.
- **Aviso** `components/publico/install-card-hint.tsx`: en iPhone explica
  Compartir → Agregar a pantalla de inicio; en Android usa el botón de
  instalar de Chrome (`beforeinstallprompt`) o las instrucciones del menú ⋮.
  No sale en computadora ni si ya se abrió desde el ícono; "Ahora no" lo
  oculta (vuelve a salir con `?nuevo=1`).
- **Puerta pública**: las tres rutas están en `server.js` y **hay que
  agregarlas al ingress del túnel**:
  `lealtad/[A-Za-z0-9_-]+/manifest\.webmanifest|lealtad/icono/(180|192|512)|lealtad/sw\.js`.
- Pruebas: `e2e/tarjeta-pantalla-inicio.spec.ts`.

## Auditoría de la tienda (rama `auditoria-tienda`)

Correcciones a la auditoría externa de patadeperro.club/tienda (dic 2026).

- **Cantidades**: el servidor ya rechazaba cantidades ≤0, no enteras, >50 o
  mayores a las existencias (`placeOnlineOrder`). Ahora el carrito del
  navegador también se limpia al cargar (`sanitizeCartLines` en
  `components/publico/store-cart.ts`): suma repetidas, descarta negativas y
  basura, tope 50 y 30 productos.
- **Headers** (`next.config.js`): HSTS, CSP mínima (frame-ancestors,
  base-uri, object-src, form-action; no limita scripts), X-Frame-Options,
  nosniff, Referrer-Policy, Permissions-Policy (`camera=(self)`), sin
  `X-Powered-By`.
- **Metadatos públicos**: desde internet el layout ya no dice "Punto de
  venta para …"; cada ficha tiene descripción propia, canónica, Open Graph y
  JSON-LD `Product` (precio, existencias). La descripción de la tienda sale
  de las categorías reales. `lib/public-site.ts` arma URLs absolutas con
  `NEXT_PUBLIC_SITE_URL`.
- **SEO**: `app/sitemap.ts` (tienda, productos, registro, términos, aviso;
  nunca tarjetas ni pedidos), `app/robots.ts` (bloquea `/lealtad/`,
  `/tienda/pedido/`, carrito y APIs), `app/favicon.ico` (huella/logo en
  PNG), tarjetas con `noindex`, texto alternativo en el catálogo.
- **Textos** (`lib/store-text.ts`): "Última pieza", descripciones pegadas sin
  saltos se separan en párrafos con encabezado (`descriptionBlocks`),
  domicilio en mayúsculas a tipo título, link a Google Maps.
- **Datos de contacto** (Administración → Sitio web, migración
  `20261212100000_public_contact`): `publicFullAddress`, `publicEmail`,
  `publicHours`. Se usan en el aviso, los términos, el pie (con WhatsApp,
  teléfono, correo, mapa) y "recoger en tienda". Pasan por
  `publicSettings` (no son secretos).
- **Aviso de privacidad**: cubre pedidos en línea (dirección, notas), datos
  en el navegador, procedimiento ARCO (correo, identificación, plazos) y
  fecha (`PRIVACY_UPDATED` en `lib/legal.ts`).
- **Términos** `app/terminos`: cambios 7 días con ticket/folio, ropa de
  segunda mano sin cambios, defecto de fábrica con reembolso, Profeco.
  `TERMS_UPDATED` en `lib/legal.ts`.
- **"Mi tarjeta"**: la tarjeta guarda su código en el navegador
  (`CARD_CODE_KEY`); la tienda y `/registro` llevan a ella. No hay búsqueda
  por teléfono a propósito (cualquiera vería la tarjeta de otro).
- **Caja**: `customerVerified` en `order-customer-store.ts`. Elegido con el
  QR de la tarjeta (el código escrito en el buscador), recién creado o con
  registro web confirmado = identificado; buscado por nombre/teléfono, hay
  que tocar "Sí, es …" antes de que aparezcan sus cupones en el cobro. Los
  descuentos permanentes de nivel no cambian.
- **404 pública**: lleva a la tienda, no al POS.
- **Puerta pública**: `server.js` agrega `/terminos`, `/sitemap.xml`,
  `/robots.txt`; **hay que agregarlos al ingress del túnel**:
  `terminos/?|sitemap\.xml|robots\.txt`.
- Pendiente: Cloudflare Turnstile (el usuario lo dejó para después; hoy hay
  límite por IP y campo trampa). El mensaje de "ese teléfono ya tiene
  tarjeta" en el registro se conserva (ayuda al cliente) y está limitado
  por IP.
- Pruebas: `e2e/auditoria-tienda.spec.ts`.

## Auditoría UX/QA del POS, dic 2026 — prioridad media (rama `fix/auditoria-dic2026-media`)

- **H3** El "¿A nombre de quién?" de Para llevar / A domicilio se guarda al
  cobrar directo (`checkout-form.tsx` y `createSale` ya no lo limitan a
  Mesa; máx. 60). Ticket, Caja y Ventas ya lo mostraban.
- **H4** `Branch.shiftWarnHours` (default 24, Configuración → Caja, 4–168):
  el POS muestra un aviso con fecha, días y quién abrió la caja cuando el
  turno rebasa ese tiempo (calculado en `app/pos/page.tsx`, en el
  servidor). La cabecera de la cuenta dice "Caja: <quien abrió>" junto a
  "Atiende". Migración `20261212110000_shift_warn_hours`.
- **H5** "Recibido" y los montos del pago dividido no aceptan negativos:
  error en línea, `aria-invalid` y el botón no dice "Faltan".
- **H6** `components/ui/use-focus-trap.ts`: el diálogo "¿Quién atiende esta
  venta?" deja inerte todo lo demás y Tab / Shift+Tab ciclan dentro. Las
  pruebas que identifican con PIN deben esperar a que el diálogo se cierre.
- Pruebas: `e2e/auditoria-dic2026.spec.ts` (H1–H5; H1 usa Soya, la leche
  que existe en la base de prueba) y `e2e/a11y.spec.ts` (H6).

## Auditoría UX/QA del POS, dic 2026 — prioridad baja (rama `fix/auditoria-dic2026-baja`, sobre la de prioridad media)

- **H7** Búsqueda por relevancia (`searchRank` / `sortByRelevance` en
  `lib/search.ts`): nombre exacto, empieza con, palabra que empieza con,
  contiene, y al final lo que coincidió por categoría.
- **H8** `notify(msg, variant, action, { placement: "catalogo" })`: los
  "Deshacer" del POS salen sobre el catálogo, a la izquierda de la columna
  de la cuenta (360/400/440 px). Máximo 3 avisos por lugar.
- **H9** El PIN vacío dice "Escribe tu PIN" (login y PIN por venta); en
  Empleados, "Sin cambios" en vez de puntos.
- Pruebas: `e2e/auditoria-dic2026-baja.spec.ts`, `tests/unit/search.test.ts`.

## Auditoría UX/QA del POS, dic 2026 — calidad y pruebas (rama `fix/auditoria-dic2026-calidad`, sobre la de prioridad baja)

- `tsx` en devDependencies; `npm run test:unit` corre `tests/unit` (27
  pruebas). El shim de `localStorage` vive en
  `tests/unit/setup-local-storage.ts` y se importa primero: Node 26 trae su
  propio `localStorage` y la asignación simple ya no lo reemplazaba.
- CI (`.github/workflows/ci.yml`): tipos, `eslint .` y pruebas unitarias en
  cada push a main y en cada PR. La e2e sigue siendo local (necesita
  PostgreSQL y build).
- `subtotal()` del carrito suma en centavos enteros. `MAX_LINE_QUANTITY`
  (99, `lib/constants.ts`) en `addLine`/`incrementLine`, en el "+" del POS
  y en el servidor (`createSale`/`addItemsToTab` y `updateTabItemQuantity`).
- Corrida e2e del 25/11 "failed" sin pruebas: el default de
  `E2E_DATABASE_URL` era `postgres:postgres@localhost:5432`, que en esta Mac
  rechaza la contraseña (la base de prueba está en 5433), así que
  `prepare-db` fallaba antes de la primera prueba. Ahora se toma el
  `DATABASE_URL` del `.env` y la config se niega a correr si la base no
  termina en `_test`. Esa corrida se hizo desde `~/coffee-pos` (producción):
  no repetir.
- `eslint .` limpio (además de `next lint`): `server.js` y `*.config.js`
  pueden usar `require`; se ignora `next-env.d.ts`.

## Auditoría UX/QA del POS, dic 2026 — mejoras de UX (rama `fix/auditoria-dic2026-ux`, sobre la de calidad)

- **Temperatura en la línea y el ticket**: `lib/variant-label.ts`
  `variantLabel(nombre, temperatura)` → "Chico · Caliente" (no se repite
  si el nombre ya la trae). Se usa al agregar desde el diálogo y desde el
  lector de código de barras, y en `lib/receipt.ts` (ticket y Ventas).
- **Domicilio al pulsar Cobrar**: sin cliente o sin dirección no se abre
  el cobro; `order-customer-store.ts` guarda `domicilioError` y
  `customer-picker.tsx` lo muestra bajo el campo Cliente (`#domicilio-error`),
  con foco en el campo que falta. El servidor sigue validando igual.
- **Folio en "Venta registrada"**: `lib/folio.ts` `saleFolio()` (mismo folio
  del ticket y Ventas), testid `folio-venta`.
- **Menú lateral**: los que no son ADMINISTRADOR ya no veían Administración.
  Un administrador que entró con PIN ve esos módulos agrupados y colapsados
  en "Administración (N)" con candado; con password se ven abiertos y sin
  candado. `AuthenticatedShell` ahora es async y lee `getSessionAuthLevel()`.
- **Más vendidos**: `lib/catalog.ts` `getTopSellerProductIds()` (piezas de
  ventas COMPLETADAS de los últimos 30 días, 8 productos); el POS lo cruza con
  el catálogo, así que no aparece lo inactivo. Se oculta al buscar.
- **Cafetería / Pet Shop en el POS**: `CatalogCategory.businessUnit`; el
  selector solo aparece si hay productos de los dos negocios. El buscador
  sigue buscando en todo el catálogo.
- **Regreso de subcategorías**: el botón lleva el nombre de la categoría
  padre ("← Café y Espresso", nombre accesible "Volver a …").
- **Celular (< 640 px)**: `CategoryDrilldown` pone las categorías en una fila
  con scroll horizontal arriba, en una línea cada una.
- Pruebas: `e2e/auditoria-dic2026-ux.spec.ts`, `tests/unit/variant-label.test.ts`;
  `e2e/fase3-datos.spec.ts` (QA-012) ahora espera el aviso al pulsar Cobrar.

## Auditoría del sistema 10/12/2026 — prioridad alta (rama `fix/auditoria-sistema-alta`)

- **S1 Reportes → Utilidad**: el cálculo vive en `lib/profit.ts`
  `buildProfitReport` (puro, con pruebas en `tests/unit/profit.test.ts`);
  `lib/reports.ts` `getProfitReport` solo junta los datos.
  - Ingresos SIN IVA: cada línea recibe su parte de `total − taxAmount` de la
    venta en proporción a su importe (reparte también el descuento). Con
    `taxMode` NINGUNO no hay IVA guardado y el ingreso es el total.
  - Costo: receta (insumos con proveedor seleccionado) o, en reventa de Pet
    Shop, el costo del proveedor de su artículo de inventario (antes contaba
    $0). Una receta que da $0 cuenta como sin costo.
  - Sin costo registrado: grupo aparte con aviso; no entra al costo, al margen
    ni al margen %.
  - Prueba: `e2e/auditoria-sistema-alta.spec.ts`.
## Auditoría del sistema 10/12/2026 — prioridad media (rama `fix/auditoria-sistema-media`)

- **S2 Formularios** (Clientes → Nuevo/editar, carrito de la tienda,
  registro): `lib/form-check.ts` revisa todos los campos a la vez con las
  mismas reglas del servidor; cada error va bajo su campo
  (`aria-invalid` + `aria-describedby` → `<id>-error`), el foco va al primero
  y arriba del botón sale "Revisa los N campos marcados." (role=alert).
  `FieldError live={false}` evita que cada error se anuncie por separado.
  `Input` marca el borde en rojo con `aria-invalid`.
- **S3 404 de clientes**: `components/publico/public-not-found.tsx` en
  `app/tienda/not-found.tsx`, `app/registro/not-found.tsx` y
  `app/lealtad/[code]/not-found.tsx`; los catch-all `app/tienda/[...rest]` y
  `app/registro/[...rest]` hacen que una ruta inexistente use esa 404 (la
  general sigue mandando al POS desde la red del café).
- **S4 Resumen de Administración**: "desde el 9 dic., 08:15" si el turno no es
  de hoy (`lib/time.ts` `shiftOpenedSince`), quién lo abrió y aviso si pasa de
  `shiftWarnHours` (Caja y turnos, 24 por defecto).
- **S5 Datos QA**: `npm run qa:archivar` lista (sin cambiar nada) códigos
  `QA-…`, promociones `QA …`, órdenes de compra de ≤ $0.05 sin nada recibido y
  ventas con mesa `QA-…`/`QAT-…`. Con `-- --aplicar` pide escribir ARCHIVAR y,
  en una transacción: borra los códigos sin uso (desactiva los usados), borra
  promociones y órdenes, y cancela las ventas con motivo (sin regresar
  inventario). Lógica en `lib/qa-data.ts`. Respaldar antes.
- Pruebas: `e2e/auditoria-sistema-media.spec.ts`.
## Auditoría del sistema 10/12/2026 — prioridad baja (rama `fix/auditoria-sistema-baja`)

- **S6 Stock bajo**: `components/inventario/low-stock-card.tsx`, la misma tarjeta
  en el Resumen de Administración y en Compras: `unitLabel()`, "negativo"
  (`lib/stock-status.ts`, también en Inventario), texto de 12 px y "Pedir" →
  `/compras/nueva?insumo=<id>`, que abre la orden con el insumo y el proveedor
  que lo cotiza (`NewOrderForm initialIngredientId`).
- **S7 Ventas**: si "Desde" > "Hasta" se intercambian (ya lo hacía) y ahora se
  avisa como en Reportes (`parseSalesParams().swapped`).
- **S8**: cumpleaños con `max` = hoy. Mascotas ya lo tenía; cliente y registro
  van en la rama de prioridad media (`lib/form-check.ts todayKey`).
- **S9** `looksLikeBarcode(text, isKnownCode)`: ≥ 6 dígitos o un código que ya
  existe; "latte2" + Enter vuelve a ser una búsqueda.
- **S10** `normalizePhoneMx` acepta "+52 1 …" / "521…" (quita el 1).
- **S11** Configuración → Negocio avisa si falta el domicilio completo (Sitio
  web), que es el que usa el aviso de privacidad.
- **S12** ya estaba (sin candados con sesión de password, rama
  `fix/auditoria-dic2026-ux`).
- **S13** Promociones: "Activa"/"Inactiva" (paquetes "Activo"), con mayúscula
  como en Descuentos.
- Pruebas: `e2e/auditoria-sistema-baja.spec.ts`,
  `tests/unit/auditoria-sistema-baja.test.ts`.

## Auditoría del sistema 10/12/2026 — pruebas (rama `fix/auditoria-sistema-pruebas`)

- `tests/unit/lib.test.ts`: 19 pruebas de funciones puras de `lib/` (tiempo
  en la zona de la sucursal, cumpleaños, búsqueda, códigos de barras,
  validaciones, unidades, alergias y caducidad). Corren con
  `npm run test:unit` y en CI (`.github/workflows/ci.yml`).

## Rediseño UX del POS — fase 1: velocidad y layout de caja (rama `ux/pos-fase1-velocidad`)

Auditoría del 11/12/2026. No toca la base de datos.

- Catálogo con espacio garantizado (`pos-workspace.tsx`): la columna tiene
  `min-h-[34rem]` para buscador + más vendidos + 2 filas de tarjetas; si la
  barra de arriba crece, se recorre toda la columna (`overflow-y-auto`).
- Barra de la orden en una fila (`order-bar.tsx`): etiquetas cortas
  ("Llevar", "Domicilio"; el nombre accesible es el completo), campo de
  mesa/nombre de 112 px y botones de caja solo con ícono hasta 2xl (contador
  como burbuja). Con "Mesa" + cliente no cabe a 1440 px y baja a 2 filas.
- Cliente en un chip (`customer-picker.tsx` `CustomerChip`): nombre,
  🎂, mascotas (con "alergias" si alguna tiene), "Registro web", "✓ Sí, es"
  (nombre accesible "Sí, es <nombre>") y quitar. Se expande para mascotas,
  confirmar registro web y mandar la tarjeta; se abre solo si hay registro
  web por confirmar o un cliente recién creado.
- Aviso de turno largo de una línea y ocultable por sesión del navegador
  (`sessionStorage` `aviso-turno-oculto:<turno>`).
- Un toque para Pet Shop (`lib/pos-quick.ts` `isQuickAddProduct`): una sola
  presentación y sin modificadores → se agrega con aviso y "Deshacer". La
  comida de la cafetería también es reventa, pero sigue abriendo el diálogo
  porque la nota elige ("de pavo").
- Diálogo de producto: pie en una fila (Total + Agregar) y ejemplo de nota
  según el producto (`notesPlaceholder`).
- Atajos (leyenda en la barra de sesión desde lg): "/" busca, Enter agrega
  el único resultado, F2 pulsa el botón con `data-shortcut="cobrar"` visible
  (Cobrar del carrito o del cobro), Esc pulsa `data-shortcut="cerrar"` (Atrás
  del cobro) o limpia la búsqueda. Con un diálogo abierto no hacen nada.
- Cobro (`checkout-form.tsx`): las secciones de Efectivo, Tarjeta y
  Transferencia ocupan la misma celda de un grid (las ocultas con
  `invisible`), así el botón de cobrar no se mueve.
- PIN por venta: con `requirePinPerSale`, tocar un producto con el resultado
  de la venta a la vista ya no lo abre aunque `locked` todavía no llegue del
  servidor (carrera que hacía fallar `pin-por-venta.spec.ts`).
- Pruebas: `tests/unit/pos-quick.test.ts` y `e2e/pos-fase1.spec.ts` (filas
  de productos a 1024×768 y 1440×900 con cliente y aviso, 8 toques para
  Latte Mediano + Soya + shot + juguete, atajos, cobro estable). `addProduct`
  de `e2e/helpers.ts` acepta productos de un toque.

## Rediseño UX del POS — fase 2: extras, redondeo, piezas únicas y lealtad (rama `ux/pos-fase2-extras`)

Auditoría del 11/12/2026. Migración `20261213100000_pos_extras_redondeo`:
solo agrega columnas (no borra ni cambia datos).

- Extras curados: `Ingredient.soldAsExtra` + `extraName`. Inventario →
  Editar insumo → "Extra en caja" ("Se vende como extra", nombre en el botón,
  precio). Solo esos salen como botones rápidos en el diálogo del producto
  ("+Shot $12", un toque = una dosis estándar, "×N" si se repite).
  `actions/pos.ts` rechaza un extra no marcado. **Al desplegar no hay
  ninguno marcado**: hay que marcar Shot, Vainilla, Crema, etc. en Inventario
  o el diálogo no muestra extras.
- Redondeo: `Branch.priceRoundingStep` (1 o 0.5), en Configuración → Costos
  y precios → "Redondeo en caja". `lib/price-rounding.ts` `roundPrice` se
  aplica a los `priceDelta` de modificadores (leches) en `getCatalog` y al
  cobrar, y al precio calculado de extras sin precio fijo (costo ÷ % de food
  cost, mínimo un paso, `extraComputedPrice`). Los precios capturados a mano
  no se tocan.
- Piezas de Pet Shop: `CatalogVariant.stock` (piezas del artículo de
  inventario de la variante). `cart-store.ts` `lineCap` topa "+" y los
  toques en lo disponible; tarjeta y línea dicen "Pieza única" / "Quedan N"
  (≤ 5, `piecesLabel`). `assertStockOrAllowed` no deja vender de más piezas
  de Pet Shop ni con permiso de faltantes, y el cobro lo avisa y desactiva el
  botón. El cobro vuelve a pedir total y faltantes cada vez que se abre
  (prop `open`), porque el formulario no se desmonta.
- Carrito: etiqueta Cafetería / Pet Shop en cada línea y "$X c/u" con
  cantidad > 1.
- Cliente: el chip muestra "★ 120 pts · Oro" (o "Café 120 · Pet 30") y los
  cupones vigentes (`getCustomerLoyaltyChip`); el detalle, puntos y nivel por
  programa. La búsqueda acepta el código de la tarjeta o el enlace del QR de
  "Mi tarjeta" (`cardCodeFromScan`) y, si coincide con una sola tarjeta, lo
  elige ya verificado.
- Pruebas: `tests/unit/pos-fase2.test.ts` y `e2e/pos-fase2.spec.ts`.
  `ensureShotExtra()` de `e2e/helpers.ts` marca "Café en grano" como extra
  "Shot" (la semilla no marca ninguno).

## Rediseño UX del POS — fase 3: pedidos en línea, corte de caja y resiliencia (rama `ux/pos-fase3-pedidos-corte`)

Auditoría del 11/12/2026. No toca la base de datos.

- Pedidos en línea en toda la app: `OnlineOrdersProvider`
  (`components/layout/online-orders-context.tsx`) vive en
  `AuthenticatedShell` para quien tiene `VENTA_REALIZAR`. Consulta el
  contador cada 15 s (`ONLINE_ORDERS_POLL_MS`) y al volver a la pestaña.
  Con pedidos nuevos:
  - aviso, título "(N) …";
  - número en el menú lateral;
  - píldora "N nuevos" en la barra de sesión (a cualquier ancho);
  - el botón del POS dice "N nuevos" en vez de solo el ícono.

  En `/pedidos` la lista se refresca sola cuando cambia el contador (ya no
  cada 30 s).
- Sonido opcional por dispositivo (`localStorage` `pedidos-sonido`), con
  dos tonos de Web Audio. Se prende en Pedidos en línea o en el panel del
  POS (`OrderSoundToggle`).
- Panel rápido del POS (`online-orders-panel.tsx`): pedidos nuevos y listos
  con "Listo" y "Cobrar" (`/pos?pedido=<id>`, el mismo camino que "Cobrar en
  caja"). Lo demás sigue en Pedidos en línea.
- Corte (`close-shift-dialog.tsx`):
  - "Contar por billetes y monedas" llena "Efectivo contado"
    (`lib/cash-count.ts`; no se guarda el desglose);
  - aviso de turno largo en el diálogo y en Caja (`shiftWarnHours`, 24 h).

  `closeShift` ya no revalida rutas: con la revalidación, Caja pasaba a
  "Abrir turno" en la misma respuesta y se perdía "Imprimir corte de caja".
  El diálogo refresca al cerrarse.
- Cobro (`checkout-form.tsx`):
  - los pagos divididos se reinician si cambia la cuenta;
  - "Paga con $X" sugiere los siguientes billetes redondos arriba del total
    (`suggestedCashAmounts`).
- Barra de la orden: el chip del cliente bajó a `basis-52` para que, con el
  botón "N nuevos", siga en una fila a 1440 px.
- `e2e/prepare-db.mjs` repone el vaso de 8 oz de la base de prueba a 500 si
  bajó de 100: los seeds no reponen inventario y tras varias corridas el
  cobro pedía "de todos modos" y tumbaba pruebas sin relación.
- Pruebas: `tests/unit/pos-fase3.test.ts` y `e2e/pos-fase3.spec.ts`:
  - pedido visible en < 30 s estando en Caja;
  - panel con Listo/Cobrar y sonido recordado;
  - "Paga con" y reinicio de pagos divididos;
  - doble clic y cobro sin red, con una sola venta;
  - corte contando billetes en un turno propio de 26 h, que la prueba aparta
    y restaura.

## Auditoría integral 21/12/2026 (rama `claude/friendly-goldberg-u883pq`)

Detalle completo en [`docs/auditoria-2026-12-21.md`](auditoria-2026-12-21.md).

- `resolveSaleItems(tx, items, { strict, onlineOrderId })`: `strict` para
  líneas nuevas (variante/producto activos, modificadores de esa variante);
  sin `strict` solo para recalcular líneas ya guardadas
  (`computeTabItemConsumption`).
- Pedido en línea en caja: precio del pedido si el actual es mayor
  (`lib/online-order-price.ts`); `previewSaleTotal` y `previewDiscountCode`
  reciben `onlineOrderId` para mostrar lo mismo que se cobra.
- `findShortages` descuenta las piezas apartadas por pedidos NUEVO/LISTO
  (`reservedPiecesByVariant`), salvo las del pedido que se cobra.
- El cobro muestra el error del cálculo previo en vez de quedarse en
  "Calculando…".
- Migración `20261222100000_indices_auditoria` (índices de ventas,
  movimientos de inventario y caja, turnos).
- `playwright.config.ts` fija `process.env.DATABASE_URL` a la base de
  prueba; CI corre la suite e2e (job `e2e`).
- Pruebas: `tests/unit/auditoria-2026-12-21.test.ts`,
  `e2e/auditoria-2026-12-21.spec.ts`.

## Devoluciones y cambios en caja (22/12/2026)

Detalle en [`docs/devoluciones.md`](devoluciones.md).

- `createSaleReturn`, `findSaleForReturn` y `lookupVoucher` están en
  `actions/pos.ts`, porque reutilizan `reconstructTabItem` y
  `computeTabItemConsumption`. Pantalla: `/caja/devolucion`
  (`components/caja/sale-return-form.tsx`).
- El reembolso se calcula con `lib/return-math.ts` (función pura, en
  centavos) y la venta se carga con `lib/returns.ts`.
- Los vales están en `lib/vouchers.ts`: el cobro descuenta del saldo con una
  actualización condicional, y `cancelSale` regresa el saldo.
- Se agregó `PaymentMethod.VALE`. Ningún `Record<PaymentMethod, …>` puede
  omitirlo. Los métodos configurables están en
  `CONFIGURABLE_PAYMENT_METHODS`.
- En el corte, `retirosTotal` ya no incluye los reembolsos en efectivo
  (`CashMovement.saleReturnId`); se muestran aparte con
  `getShiftReturnsSummary` (`lib/shift-returns.ts`).
- Los reportes usan `netOfReturns`: la devolución resta en la fecha de la
  venta original.
- Una venta con devoluciones no se puede anular (`cancelSale` lo rechaza).
- Migración: `20261222120000_devoluciones`.

## Cuentas de clientes (tienda en línea)

- Teléfono + contraseña (`lib/customer-account.ts`). Cookie propia `pdp_cliente` (iron-session, 180 días), separada de la de empleados; `customers.sessionVersion` va en la cookie y sube al cambiar la contraseña (cierra las demás sesiones).
- La contraseña se crea: al registrarse en `/registro` (obligatoria), desde la tarjeta `/lealtad/<código>` si aún no tiene (`/cuenta/contrasena?tarjeta=`), o con un link de un solo uso que genera caja en Clientes → detalle (`/cuenta/contrasena?link=`, vence en 7 días; en la base solo el hash sha256).
- Rutas: `/cuenta`, `/cuenta/entrar`, `/cuenta/contrasena` y `POST /api/cuenta/{entrar,salir,contrasena,favoritos}` (JSON, permitidas en la puerta pública de `server.js`).
- Límites: intentos fallidos por IP (los de Configuración → Seguridad, scope `cliente-entrar`) y 10 por teléfono por hora; mismo mensaje si el teléfono no existe.
- Favoritos: localStorage (`pata-de-perro-favoritos`); con sesión se juntan con los de la cuenta (`customer_favorites`) y cada cambio se guarda ahí. Cerrar sesión los borra del celular junto con la tarjeta guardada.

## Convenciones a mantener

- Toda mutación que toque inventario o dinero va en una transacción de
  Prisma (`prisma.$transaction`), como en `actions/pos.ts`.
- Los Server Actions que devuelven datos a un client component deben
  devolver objetos planos, no registros de Prisma directos (ver el bug de
  arriba).
- La sucursal sigue siendo fija (`DEFAULT_BRANCH_ID`) hasta que se aborde
  Fase 5 explícitamente — no empezar a parchear multi-sucursal a medias en
  otros módulos.
- Nuevos componentes de UI van en `components/ui/` siguiendo el mismo
  patrón sin Radix, a menos que la funcionalidad ya lo justifique (ese es
  el momento de adoptar Radix real, no antes).
- Toda Server Action que mute algo sensible (dinero, inventario, recetas,
  empleados) debe llamar `requirePermission` (`lib/permissions.ts`) con el
  permiso que le corresponda de la matriz en `prisma/seed.ts`, y validar que
  el `employeeId` que recibe del cliente coincide con
  `getSessionEmployeeId()` — no confiar en un `employeeId` de parámetro sin
  verificar. Ver `actions/inventory.ts`/`actions/recipes.ts`/`actions/pos.ts`
  para el patrón exacto. Para acciones de Administración (que no reciben
  `employeeId` del cliente en absoluto) usar `requirePasswordSession()` en
  vez de `getSessionEmployeeId()`, ver `actions/employees.ts`.
- Un `useState` inicial en un client component nunca debe usar un valor no
  determinista (`crypto.randomUUID()`, `Date.now()`, `Math.random()`) — ese
  inicializador corre tanto en SSR como al hidratar y un valor distinto en
  cada corrida rompe la hidratación (bug real encontrado en Recetas, ver
  arriba). Usar un valor fijo o derivado de datos reales para el estado
  inicial; los valores aleatorios son seguros solo en código que corre
  exclusivamente en el cliente (ej. un handler de "agregar fila").
- **Apariencia global (color/tipografía/tamaño/modo) vive en `lib/theme.ts`
  + `Branch.theme*`, nunca hardcodeada en un componente**: cualquier UI
  nueva debe usar las clases de token existentes (`bg-primary`,
  `text-foreground`, `border-border`, `rounded-md`/`rounded-lg` atados a
  `var(--radius)`, etc.) en vez de colores/radios sueltos, para que
  quede bajo el control de Administración → Apariencia. Si hace falta
  una opción nueva (una paleta, una fuente), agregarla a los registros
  de `lib/theme.ts` (`COLOR_PALETTES`/`FONT_FAMILIES`/`FONT_SIZES`) y a
  `lib/fonts.ts` si es tipografía — nunca aceptar un string libre desde
  el cliente para estas claves.

## Gastos y utilidad neta (22/12/2026)

Detalle en [`docs/gastos.md`](gastos.md).

- Compras → Gastos (`/compras/gastos`, solo ADMINISTRADOR) por mes, con
  gastos fijos que se copian al mes siguiente sin duplicar.
- Un retiro de caja puede marcarse como gasto (`actions/cash.ts`,
  `expenseCategory`), y un gasto de la pantalla puede "salir de la caja"
  (crea el retiro del turno abierto).
- Reportes → Utilidad muestra la utilidad neta (margen − gastos del
  periodo) y atajos "Este mes" / "Mes pasado".
- Devoluciones: el PIN que autoriza ahora requiere `DEVOLUCION_REALIZAR`
  (gerente y administrador), no `VENTA_CANCELAR`.
- Migración: `20261222140000_gastos`.
- Pendiente: utilidad neta por negocio (Cafetería / Pet Shop). El gasto ya
  guarda `businessUnit`, pero los ingresos del reporte no se separan aún.

## Bitácora de Administración (23/12/2026)

Detalle en [`docs/bitacora.md`](bitacora.md).

- Modelo `AuditLog` y migración `20261223090000_bitacora`. Pantalla
  Administración → Bitácora (`/administracion/bitacora`), solo lectura.
- Helpers en `lib/audit.ts`: `recordAudit`, `auditSettings` y `audited`.
  Catálogo de acciones y `diffFields`, que oculta los secretos, en
  `lib/audit-shared.ts`.
- Registra: sesiones de Administración y bloqueos; anulaciones,
  devoluciones y descuentos manuales; apertura, cierre y movimientos de
  caja; empleados; toda la configuración (más Slack y WhatsApp); precios y
  productos; códigos y promociones; ajustes, conteos e insumos borrados;
  órdenes recibidas o canceladas; gastos.
- Pendiente: no hay retención ni archivo de entradas viejas (crece sin
  límite; a este volumen no preocupa). Tampoco se registran altas de
  producto ni cambios de receta sin precio.

## Verificación en dos pasos y sesiones de Administración (23/12/2026)

Ítem 4 de la lista de funcionalidades. Guía de uso: `docs/verificacion-dos-pasos.md`.

- **Activación:** Administración → Mi cuenta (`/administracion/mi-cuenta`, `actions/account.ts`). Se escanea un QR, se confirma con un código y se muestran 8 códigos de respaldo.
- **Login en dos pasos** (`actions/session.ts`):
  - `loginAdmin` guarda `mfaPending` en la cookie y lleva a `/administracion/login/verificar`.
  - `verifyAdminMfa` revisa el código de la app o un código de respaldo (`lib/mfa.ts`) y crea la sesión.
- **Sesiones** (`admin_sessions`):
  - `startAdminSession` crea la fila. `getSessionEmployeeId` invalida cualquier sesión "password" sin fila, cerrada o vencida.
  - Se cierran al salir, al teclear un PIN encima, al desactivar al empleado o al cambiarle la contraseña. También desde Mi cuenta o desde Empleados (otro admin).
  - `setSessionEmployee` ya solo acepta "pin".
- **Exigirla:** Configuración → Seguridad, campo `Branch.requireAdminMfa`.
  - `requireAdminPage` manda a Mi cuenta a quien no la tenga; `requireAdminRole` lanza `SessionExpiredError` hacia Mi cuenta.
  - No se puede encender sin tenerla activada uno mismo.
  - Las páginas `/administracion`, `/empleados` y `/empleados/*` ahora usan `requireAdminPage`.
- **Cifrado:** la clave TOTP se cifra con una llave derivada de `SESSION_SECRET` (`lib/secret-box.ts`). Si `SESSION_SECRET` cambia, cada administrador debe volver a activarla.
- **Pruebas:**
  - `tests/unit/mfa.test.ts`: vectores del RFC 6238, base32, ventana de ±1 paso, códigos de respaldo y descripción del equipo.
  - `e2e/mfa.spec.ts`: activar, login con código, no reusar un código, respaldo de un solo uso, cerrar las demás sesiones, reset por otro admin, exigirla, y no poder exigirla sin tenerla.
- **Deploy:** `npx prisma migrate deploy` (migración `20261223120000_mfa_sesiones`). Al actualizar, las sesiones de Administración abiertas se cierran.

## Conciliación de pagos (23/12/2026)

Es el ítem 5 de la lista de funcionalidades. La guía de uso está en `docs/conciliacion-pagos.md`.

- **Pantalla:** `/reportes/conciliacion?mes=YYYY-MM`. Es una ruta propia dentro de la navegación de Reportes (`CONCILIACION_HREF`) y la ven quienes tienen `REPORTE_UTILIDAD_VER`.
- **Esperado por día y método** (`lib/reconciliation.ts` `getExpectedByDay`): pagos con TARJETA o TRANSFERENCIA de ventas COMPLETADA, menos `SaleReturn.refundAmount` con ese mismo `refundMethod`. El día se toma de `Sale.createdAt` en la zona de la sucursal.
- **`PaymentReconciliation`** (única por branch, fecha y método):
  - guarda una foto de `expected`, más `received`, `fee`, `note` y quién concilió;
  - si la diferencia no es cero, la nota es obligatoria;
  - el estado "cambio" aparece cuando la foto ya no coincide con lo esperado actual.
- **Transferencias:** `SalePayment.verifiedAt` y `verifiedById`, desde `setTransferVerified`.
- **Bitácora:** categoría `pagos` (`pagos.conciliar`, `pagos.desconciliar`, `pagos.confirmar`, `pagos.desconfirmar`).
- **Pruebas:**
  - `tests/unit/conciliacion.test.ts`;
  - `e2e/conciliacion.spec.ts`: diferencia con nota y luego cuadra; anulación posterior que deja el día en "Cambió, revisar"; confirmar y desconfirmar una transferencia; un barista no entra.
- **Deploy:** `npx prisma migrate deploy`, con la migración `20261223150000_conciliacion_pagos`.

## Recompra: ritmo personal, resultados e historial (23/12/2026)

Es el ítem 6 de la lista de funcionalidades. Ya existían Clientes → Recordatorios ("Te extrañamos" y "Resurtido" a días fijos) y su envío automático. Este cambio los mejora. La guía está en `docs/recordatorios-recompra.md`.

- **Ritmo personal** (`lib/reminder-cadence.ts`):
  - Con dos o más resurtidos de un producto, el recordatorio de Pet Shop sale a la mediana del intervalo de ese cliente, con un mínimo de 7 días y un máximo de 180.
  - Las compras con menos de 3 días entre sí cuentan como un solo resurtido.
  - Un producto con 0 días sigue apagado.
  - `getDueReminders` ahora regresa `cadenceDays` y `basis` por producto.
  - Se controla con `Branch.reminderPersonalCadence` (encendido de fábrica). `ReminderSettings` lo acepta como opcional.
- **Resultados** (`lib/reminder-results.ts`): recordatorios mandados en los últimos 90 días (`CustomerReminder` con ENVIADO) y quiénes compraron de esa área en los 14 días siguientes, con el total vendido.
- **Historial en la ficha del cliente:** `WhatsAppMessage` junto con los `CustomerReminder` atendidos a mano (los automáticos no se duplican).
- **Pruebas:**
  - `tests/unit/recompra.test.ts`.
  - `e2e/recordatorios.spec.ts`: ritmo personal, apagado, producto en 0, resultados y mensajes en la ficha.
- **Deploy:** `npx prisma migrate deploy`, migración `20261223170000_recompra_ritmo`.

## Avísame cuando llegue (23/12/2026)

Es el ítem 7 de la lista de funcionalidades. La guía está en `docs/avisame.md`.

- **Modelo:** `StockAlert` (una por teléfono y opción mientras esté pendiente), `WhatsAppConfig.sendStockAlerts` (encendido de fábrica) y el tipo `AVISO_EXISTENCIA` con la plantilla `aviso_existencia`.
- **Alta pública:** `POST /api/tienda/avisame`, agregada a `PUBLIC_POST_PATHS` en `server.js`. Tiene límite por IP, campo trampa, un máximo de 10 avisos pendientes por teléfono, y solo acepta opciones agotadas que están en la tienda.
- **Envío automático:** `processStockAlerts` corre cada minuto en `lib/whatsapp-scheduler.ts`, de 9 a 20 h.
  - Toma cada aviso con `updateMany` para que no se mande dos veces.
  - Si falla, lo regresa a "Ya llegó" y no lo reintenta solo: lo detecta por el `dedupeKey` `aviso-existencia:<id>`.
- **Pantalla:** Clientes → Avísame, con "Ya llegó" (link wa.me, Quitar), "Esperando existencia" por opción y Resultados (compra de esa opción en los 14 días siguientes, en línea por teléfono o en caja por cliente).
- **Helper:** `getStoreVariantStock` en `lib/online-store.ts` da la existencia de variantes que siguen en la tienda.
- **Deploy:**
  - Correr `npx prisma migrate deploy` (migración `20261223190000_avisame`).
  - Dar de alta la plantilla `aviso_existencia` en Meta.

## Carritos sin terminar (23/12/2026)

Es el ítem 8 de la lista de funcionalidades. La guía está en `docs/carritos-abandonados.md`.

- **Modelo:** `SavedCart` (una por teléfono mientras esté abierta), `WhatsAppConfig.sendAbandonedCarts` (apagado de fábrica) y el tipo `CARRITO_PENDIENTE` con la plantilla `carrito_pendiente` (Marketing).
- **Guardado:**
  - Se guarda en "Revisar pedido" (`POST /api/tienda/carrito`, agregado a `PUBLIC_POST_PATHS`). Si los datos son inválidos se ignora en silencio, para no estorbar el pedido.
  - El pedido marca `orderedAt` en todos los carritos abiertos de ese teléfono (`after()` en `app/api/tienda/pedido`).
- **Recuperar:** `/tienda/carrito?recuperar=<token>` llama a `GET /api/tienda/carrito?recuperar=`, agrega al carrito las piezas que falten y limpia la URL.
- **Abandonado:** abierto, de entre 3 h y 7 días de antigüedad, y con algo que siga en la tienda.
- **Automático:**
  - `processAbandonedCarts` corre cada minuto, de 9 a 20 h, y solo manda a clientes con `whatsappOptInAt`.
  - Toma cada carrito con `updateMany` y lo regresa a la lista si el envío falla.
  - No reintenta solo: lo detecta por el `dedupeKey` `carrito-pendiente:<id>`.
- **Resultados:** pedido en línea con el mismo teléfono en los 7 días siguientes al recordatorio.
- **Deploy:**
  - Correr `npx prisma migrate deploy` (migración `20261223210000_carritos_abandonados`).
  - Dar de alta la plantilla `carrito_pendiente` si se enciende el envío automático.

## Venta complementaria (23/12/2026)

Es el ítem 9 de la lista de funcionalidades. La guía está en `docs/venta-complementaria.md`.

- **Cálculo:**
  - Cuenta los pares de productos por compra: ventas COMPLETADAS, más los pedidos en línea abiertos que aún no se cobran. Mira los últimos 180 días.
  - Un par cuenta con 2 compras o más.
  - Si no alcanza, completa con lo más vendido de la misma categoría principal.
  - Excluye lo agotado y lo que ya está en el carrito.
- **Caché:** 15 min en memoria (`COMPLEMENT_CACHE_SECONDS`; las e2e usan 0 en `playwright.config.ts`).
- **Pantallas:**
  - "Combínalo con" en `app/tienda/producto/[productId]`.
  - "Agrega a tu pedido" en el carrito, con `&sugerencias=1` en `GET /api/tienda/carrito`.
- **Pendiente posible:** que Administración elija a mano los complementos de un producto; sugerencias en el POS.

## Apartados (24/12/2026)

Es el ítem 10 de la lista de funcionalidades. La guía está en `docs/apartados.md`.

- **Modelo:**
  - `OnlineOrder.kind = APARTADO`, con `dueAt`, `createdById` y `voucherId`.
  - `LayawayPayment` registra los abonos: el turno, el empleado y el `cashMovement` cuando es efectivo.
  - Migración: `20261224090000_apartados`.
- **Reutiliza:**
  - el apartado de piezas de los pedidos (NUEVO/LISTO);
  - el cobro en caja (`/pos?pedido=<id>`);
  - los vales (`lib/vouchers.ts`): los abonos se juntan en un vale que solo paga su apartado (`assertVoucherUsable`).
- **Pedidos en línea:** `listOnlineOrders`, `countOrders`, `getOrderByToken`, `/cuenta` y los resultados de carritos filtran `kind: "PEDIDO"`. Marcar listo y cancelar también, solo sobre pedidos.
- **Conciliación** (`lib/reconciliation.ts`) suma los abonos con tarjeta o transferencia por día.
- **Pendiente posible:**
  - recordatorio por WhatsApp antes del vencimiento;
  - ticket impreso del abono;
  - mostrar en el corte los abonos con tarjeta.


## Analítica de la tienda (24/12/2026)

Es el ítem 11 de la lista de funcionalidades. La guía está en `docs/analitica-tienda.md`.

- **Modelo:** `StoreEvent` (anónimo: sin IP ni cliente). Migración `20261224120000_analitica_tienda`.
- **Registro:**
  - `POST /api/tienda/evento`, que está en la puerta pública.
  - Solo guarda lo que llega por la puerta pública (`isPublicRequest`).
  - Ignora robots y "No rastrear".
- **Reporte:** `/reportes/tienda`, con el permiso de Estadísticas.
  - El menú de Reportes sale de `visibleReportSections` (`lib/navigation.ts`).
  - `ColumnChart` acepta `unit="count"`.
- **Limpieza:** a los 400 días, en la tarea de fondo.
- **Pendiente posible:**
  - embudo de la tienda completa (visita → ficha → carrito → checkout → pedido);
  - mandar las búsquedas sin resultado a Calidad del catálogo (ítem 12).

## Calidad del catálogo (24/12/2026)

Es el ítem 12 de la lista de funcionalidades. La guía está en `docs/calidad-catalogo.md`.

- **Pantalla:** `/productos/calidad`, con un botón y el número de pendientes en Productos. No necesita migración.
- **Datos:** `lib/catalog-quality.ts`, que reutiliza:
  - `calculateRecipeVersionCost` para el costo de las recetas;
  - `getVariantStockInfo` para los lotes por caducidad;
  - `availableByVariant` y `STORE_PRODUCT_WHERE` para la tienda;
  - `getStoreAnalytics` para las búsquedas sin resultado.
- **Productos:** acepta `?producto=<id>` para abrir un producto directo.
- **Pendiente posible:** acciones en lote desde la lista (ocultar de la tienda los agotados, ajustar el precio al margen objetivo).

## Encuesta y opiniones (24/12/2026)

Es el ítem 13 de la lista de funcionalidades. La guía está en `docs/opiniones.md`.

- **Modelos:** `OrderSurvey` y `ProductReview` (`ReviewStatus`), más `WhatsAppConfig.sendSurveys` y el tipo `ENCUESTA_PEDIDO` con la plantilla `encuesta_pedido` (Marketing). Migración `20261224150000_encuesta_opiniones`.
- **Público:**
  - la encuesta va en `/tienda/pedido/<token>#opinion`;
  - `POST /api/tienda/encuesta`;
  - las opiniones se ven en la ficha (`ProductReviews` y `aggregateRating`) y en las tarjetas (`StoreProduct.rating`).
- **Administración:** `/clientes/opiniones`, con seguimiento de calificaciones de 3 o menos y moderación de comentarios.
- **Despliegue:** dar de alta la plantilla `encuesta_pedido` si se enciende el envío automático.
- **Pendiente posible:**
  - encuesta para ventas de mostrador (ticket con QR);
  - responder públicamente a una opinión.

## Ofertas relámpago (24/12/2026)

Es el ítem 14 de la lista de funcionalidades. La guía está en `docs/ofertas-relampago.md`.

- **Modelos:** `FlashSale` y `FlashSaleProduct`, más `OnlineOrderItem.flashSaleId` y `listPrice`. Migración `20261226100000_ofertas_relampago`.
- **Tienda:** `lib/flash-offers.ts` se aplica en `lib/online-store.ts`:
  - `withFlashOffers` en catálogo y ficha;
  - `getStoreVariants` en el carrito;
  - `placeOnlineOrder`, con el tope revisado dentro de la transacción.
- **Administración:** `/promociones/relampago`, con permiso PROMOCION_GESTIONAR.
- **Pendiente posible:**
  - aviso por WhatsApp a quien tiene el producto en favoritos;
  - filtro "En oferta" en el catálogo;
  - ofertas en mostrador.

## Entregas programadas (24/12/2026)

Es el ítem 15 de la lista de funcionalidades. La guía está en `docs/entregas-programadas.md`.

- **Esquema:**
  - `DeliveryZone.deliveryDays` y `Branch.storeDeliveryCutoff`;
  - en `OnlineOrder`: `deliveryDate`, `deliveryAttempts`, `deliveryFailedAt` y `deliveryFailReason`.
  - Migración `20261227100000_entregas_programadas`.
- **Tienda:** el carrito ofrece los próximos días de reparto de la zona y `placeOnlineOrder` revalida la fecha.
- **Pedidos en línea:**
  - "No se pudo entregar" con motivo, que el cliente ve en su pedido;
  - "Reprogramar entrega";
  - hoja de ruta imprimible en `/pedidos/ruta`.
- **Pendiente posible:**
  - aviso automático por WhatsApp al marcar "no se pudo entregar" (necesita una plantilla aprobada por Meta);
  - cupo máximo de entregas por día y zona;
  - orden de paradas por mapa.

## Cambio de precios en lote (24/12/2026)

Es el ítem 16 de la lista de funcionalidades. La guía está en `docs/precios-en-lote.md`.

- **Pantalla:** `/productos/precios`, enlazada desde Productos.
  - Filtros, regla (%, monto o precio fijo) y redondeo (al peso, $5 o terminación en 9).
  - Vista previa con margen y aplicación con confirmación.
- **Modelos:** `PriceChangeBatch` y `PriceChangeItem`, para deshacer. Migración `20261228100000_precios_en_lote`.
- **Deshacer:** no pisa precios cambiados después del lote.
- **Bitácora:** "Cambió precios" en lote y al deshacer.
- **Pendiente posible:**
  - cambios programados a una fecha;
  - cambiar precios por proveedor;
  - ajustar también las opciones de modificadores.

## Corregir venta cobrada (24/12/2026)

Es el ítem 17 de la lista de funcionalidades. La guía está en `docs/correccion-ventas.md`.

- **Pantalla:** "Corregir la venta" en `/ventas/[saleId]`.
- **Forma de pago:** solo con el turno abierto; sin tocar vales ni transferencias confirmadas.
- **Cliente:** los puntos pasan del anterior al nuevo. No se permite con devoluciones, pedidos en línea ni cupones del cliente.
- **Modelo:** `SaleCorrection`. Migración `20261229100000_correccion_ventas`. Acción de bitácora `ventas.correccion`.
- **Cambio en `awardSalePoints`:** la revisión de puntos ya dados es por venta y cliente.
- **Pendiente posible:** redistribuir montos entre formas de pago en un pago dividido.

## Kits por componentes (24/12/2026)

Es el ítem 18 de la lista de funcionalidades. La guía está en `docs/kits.md`.

- **Pantalla:** `/productos/kits`, con un botón "Kits" en Productos → Pet Shop.
- **Modelo:** `Product.isKit` y `KitComponent`. Migración `20261230100000_kits`.
- **Caja:** al venderse descuenta cada pieza (`resolveSaleItems`).
- **Tienda:** la existencia del kit sale de sus piezas, y un pedido aparta las piezas (`reservedByVariant`).
- **Pendiente posible:** kits en apartados, y que "Avísame" avise al reponer una pieza de un kit.

## Calendario de temporadas (24/12/2026)

Es el ítem 19 de la lista de funcionalidades. La guía está en `docs/temporadas.md`.

- **Pantalla:** `/promociones/temporadas`, con un aviso en el Resumen de Administración.
- **Modelo:** `Season`. Migración `20261231100000_temporadas`, que trae las temporadas de México.
- **Por temporada:** las ventas del año pasado, cómo va este año contra el anterior y lo más vendido contra la existencia de hoy.
- **Pendiente posible:** fechas que cambian cada año (Buen Fin, Día del Padre) calculadas solas, y crear una colección u oferta desde la temporada.

## Horas pico y cajeros (24/12/2026)

Es el ítem 20 de la lista de funcionalidades. La guía está en `docs/horas-pico.md`.

- **Pantalla:** `/reportes/horas`, con el mismo permiso que Estadísticas.
- **Contenido:** mapa de calor por día y hora (ventas promedio por semana), horas más fuertes, horas para reforzar (fuertes con una sola persona cobrando) y una tabla por cajero.
- **Sin migración.** Las reglas puras están en `lib/peak-hours-shared.ts`.

## Buzón de quejas y sugerencias (24/12/2026)

Es el ítem 22 de la lista de funcionalidades. El 21, material para redes, se descartó. La guía está en `docs/buzon.md`.

- **Página pública:** `/tienda/buzon`, enlazada al pie de las páginas para clientes y permitida en la puerta pública de `server.js`.
- **Avisos:** llega un mensaje a Slack y aparece una tarjeta en el Resumen de Administración.
- **Atención:** Clientes → Buzón, con estados Nuevo, En proceso y Resuelto, y una nota obligatoria para resolver.
- **Base de datos:** modelo `Feedback`, migración `20270101100000_buzon`.

## Checklists del negocio (24/12/2026)

Es el ítem 23 de la lista de funcionalidades. La guía está en `docs/checklists.md`.

- **Marcar:** `/checklists`, en el menú del POS, para cualquier empleado.
- **Editar e historial:** `/configuracion/checklists`, en Administración.
- **Resumen de Administración:** tarjeta con el avance del día.
- **Base de datos:** migración `20270102100000_checklists`, que crea las tablas y carga las listas de Apertura, Cierre y Revisión semanal.

## Cajón de dinero (24/12/2026)

Es el ítem 24 de la lista de funcionalidades. La guía está en `docs/cajon.md`.

- **Configurar y probar:** Configuración → Caja y turnos → Cajón de dinero (en red por IP; el modo USB usa `lp -o raw` y no funciona en Windows).
- **Se abre solo** al cobrar, devolver o abonar en efectivo y en retiros e ingresos de caja; si falla, la venta no se afecta.
- **Abrir sin venta:** botón "Abrir cajón" en Caja, con motivo, queda en la Bitácora (`caja.cajon`).
- **Base de datos:** migración `20270103100000_cajon` (tabla `cash_drawer_config`, apagado por omisión).
- **En el café:** después de actualizar, hay que configurar el cajón y apretar "Probar".

## Limpieza de clientes (24/12/2026)

Es la primera parte del ítem 25 de la lista de funcionalidades. La papelera va en otro PR. La guía está en `docs/limpieza-clientes.md`.

- **Pantalla:** `/clientes/limpieza`, con posibles duplicados (fusionar o descartar), importar CSV con vista previa y conteo de etiquetas.
- **Fusión:** `lib/customer-merge.ts`. Mueve todo el historial y suma puntos y sellos. El repetido queda con `mergedIntoId` y sale de listas, búsquedas, cumpleaños y envíos; su ficha redirige al que se quedó.
- **Etiquetas:** `Customer.tags`. Se editan en la ficha y se filtran en la lista (`?etiqueta=`).
- **Base de datos:** migración `20270104100000_limpieza_clientes`.

## Papelera (24/12/2026)

Es la segunda parte del ítem 25 de la lista de funcionalidades. La guía está en `docs/papelera.md`.

- **Pantalla:** `/administracion/papelera`, para restaurar o borrar para siempre. Lo vencido (30 días) se limpia al abrirla.
- **Qué llega:** productos sin ventas (ocultos con `Product.deletedAt`; se borran de verdad al vencer), insumos, gastos, temporadas, colecciones y mascotas (copia en `TrashItem.data`).
- **Productos:** el borrado real está en `lib/product-delete.ts`; `canHardDeleteProduct` lo prueba sin guardar.
- **Base de datos:** migración `20270105100000_papelera`.

## Registro de errores del sistema (24/12/2026)

Es el ítem 26 de la lista de funcionalidades. La guía está en `docs/registro-errores.md`.

- **Pantalla:** `/administracion/errores`, para revisar, marcar resuelto, borrar resueltos y probar el registro. Aviso en el Resumen.
- **Captura:** `instrumentation.ts` envuelve `console.error` y exporta `onRequestError`; `app/error.tsx` manda los errores del navegador de empleados con sesión.
- **`safeAction`:** los `TypeError` y demás errores de programación ya no muestran su mensaje técnico: se anotan con la pantalla de origen (Next cambia los nombres de las funciones al compilar).
- **Base de datos:** migración `20270106100000_registro_errores`.

## Mayoreo (24/12/2026)

Es el primero de los pendientes de prioridad baja. La guía está en `docs/mayoreo.md`.

- **Captura:** precio de mayoreo y cantidad mínima en cada presentación (tarjeta en Productos); casilla *Cliente mayorista* en la ficha del cliente.
- **Cobro:** se aplica en `resolveSaleItems` como una promoción automática ("Precio de mayoreo"), así que no se junta con otras rebajas. La vista previa del POS recibe el cliente para calcular igual que el cobro.
- **Pendiente:** precio de mayoreo en la tienda en línea y escalones de precio.
- **Base de datos:** migración `20270107100000_mayoreo`.

## Quiz "¿Qué le compro?" (24/12/2026)

Segundo de los pendientes de prioridad baja. Comisionistas se descartó. La guía está en `docs/quiz-tienda.md`.

- **Qué es:** la página `/tienda/quiz`, con acceso desde el catálogo. Pregunta mascota, tamaño, mordida, categoría, ingredientes y presupuesto, y recomienda hasta 6 productos.
- **Sin captura nueva:** usa el tamaño de perro, la mordida, los ingredientes, la categoría y el precio que ya tienen los productos.
- **Sin base de datos:** no hay migración y no se guardan respuestas.
- **Quedan:** sin conexión y varias sucursales.

## Tienda: "En construcción" antes de abrir (25/12/2026)

La guía está en `docs/tienda-proximamente.md`.

- **Antes de la fecha:** con fecha de apertura en Configuración → Sitio web (`Branch.storeLaunchAt`), la portada es la página de registro con la fecha y los premios (rediseño del 30/12/2026, `docs/tienda-proximamente.md`); no hay catálogo ni pedidos.
- **Al llegar la fecha:** abre sola si "Tienda abierta" está marcada.
- **En el código:** las páginas públicas usan `settings.storeOpen` (`lib/store-launch.ts`), no `onlineStoreEnabled`.
- **Base de datos:** migración `20270108100000_tienda_proximamente`.


## Mejoras de la tienda: categorías, marca, confianza y redes (29/12/2026)

La guía está en `docs/mejoras-tienda.md`.

- **Qué es:** cada categoría es una página propia para Google, los productos de Pet Shop tienen marca (filtro y ficha), la ficha dice los días de cambio y deja preguntar por WhatsApp, y el pie lleva redes sociales.
- **Base de datos:** migración `20270116100000_marca_y_redes`.
- **Al actualizar:** capturar la marca de los productos y las redes en Configuración → Sitio web.
- **Pago en línea:** se hizo después con Clip (sección siguiente).

## Pago en línea con Clip (30/12/2026)

La guía está en `docs/pago-en-linea.md`. El dueño eligió Clip; Mercado Pago quedó descartado.

- **Qué es:** el cliente puede pagar con tarjeta en la página de Clip. Viene apagado y se activa en Configuración → Pago en línea.
- **Base de datos:** migración `20270117100000_pago_en_linea_clip`.
- **A mano en Windows:** agregar `api/tienda/clip` al `path` de `C:\PataDePerro\tunel\config.yml`. No hay variables de entorno nuevas.
- **Sin probar contra Clip real:** no hay modo de prueba para este producto. Falta la compra real de poco monto y su reembolso.

## Cupones en la tienda y cupón de bienvenida (30/12/2026)

Fase 2 del rediseño. La guía está en `docs/cupones-tienda.md`.

- **Qué es:** el cliente usa un cupón o código al pedir en línea y paga ese total en Clip o al recibir. El cupón de bienvenida se activa con la primera compra, no al confirmar el teléfono.
- **En el código:** la regla de cupones salió de `actions/pos.ts` a `lib/discount-rules.ts`; la comparten la caja y la tienda.
- **Base de datos:** migración `20270119100000_cupon_pedido_en_linea`.
- **A mano en Windows:** agregar `api/tienda/cupon` al `path` de `C:\PataDePerro\tunel\config.yml`.

## Rediseño del POS: catálogo y cuenta (30/12/2026)

Fase 3 del rediseño. Solo presentación: precios, inventario, promociones, permisos y cobro no cambian. Sin migraciones ni variables nuevas.

- **Catálogo** (`components/pos/catalog-browser.tsx`): navegador propio del POS, ya no usa `CategoryDrilldown` (ese sigue en Productos, Compras e Inventario). Buscador y aviso de caja; Cafetería / Pet Shop y botones de caja; categorías en una fila y subcategorías en una segunda. "Todo" abre primero y se ordena con `getTopSellerProductIds` (sustituye a la fila "Más vendidos").
- **Tarjeta** (`product-card.tsx`): `<button data-testid="tarjeta-pos">` con foto de 108 px; sin foto, ícono de la categoría (o el del negocio). Muestra cuántas piezas van en la cuenta.
- **Cuenta** (`cart-panel.tsx`): el tipo de orden, la mesa y el cliente (`order-bar.tsx`) van arriba de la cuenta a cualquier ancho. Líneas por negocio (`lib/pos-catalog.ts`). "−" en la última pieza es un bote de basura; la pieza única no lleva "+". "Vaciar" ofrece Deshacer.
- **"Total" o "Subtotal":** dice "Total" solo si no hay promociones encendidas (`hasActivePromotions`), cliente elegido, pedido en línea ni cuenta retomada. En esos casos el monto final sale al cobrar.
- **Cuentas en espera:** con la cuenta vacía se listan en la columna (`HeldTabsList`, hasta 4). El botón con el número sigue abriendo el diálogo.
- **Celular:** "Ver cuenta" abre la cuenta a pantalla completa.
- **Apariencia:** letra Jost disponible y token `--card` (tarjetas blancas sobre fondo claro; ver `themeCssVars`). Colores de la marca: acento `#1A2B1E`, fondo `#F7F3ED`.
- El ancho de la cuenta (360/400/440 px) no cambió: de él dependen `dialog.tsx` y `toast.tsx`.

## Rediseño del POS: opciones de bebida (30/12/2026)

Fase 4 del rediseño. Sin migraciones ni variables nuevas; el servidor no cambia.

- **Opciones** (`components/pos/product-options.tsx`, antes `product-dialog.tsx`): ocupan el lugar del catálogo con la cuenta a la vista; en celular, toda la pantalla. El catálogo solo se oculta, así que al volver sigue en la misma categoría. Sigue siendo `role="dialog"` (no modal en tablet): de eso dependen los atajos del POS.
- **Botón:** mientras falta un grupo obligatorio dice cuál ("Elige el sabor", `chooseGroupLabel`); luego "Agregar $X" con la cantidad elegida.
- **"Cambiar":** abre la línea con lo que tenía y "Guardar $X" actualiza la misma (`updateLine` en `cart-store.ts`). Si queda idéntica a otra, se juntan. No sale en productos de un toque, en lo ya registrado de una cuenta en espera ni al cobrar un pedido en línea.
- Las opciones se cierran al terminar la venta o al quitar la línea que se estaba cambiando.

## Rediseño del POS: cobro, propina y confirmación (31/12/2026)

Fase 5 del rediseño. Sin migraciones ni variables nuevas.

- **Cobro** (`checkout-form.tsx`): ocupa el lugar del catálogo con la cuenta a la vista; en celular, toda la pantalla. Efectivo, Tarjeta, Transferencia y Dividir en una fila; el total y el botón no cambian de lugar entre métodos.
- **Teclado de efectivo** (`lib/cash-keypad.ts`): en pantalla y físico. Un código escaneado no se toma como dinero. "Exacto" y dos sugerencias de billetes; se quitó el ajuste "Botones de billetes en efectivo" (la columna `cashQuickBills` sigue en la base, sin uso).
- **Propina solo de cafetería** (`lib/tips.ts`): porcentaje sobre lo que queda de cafetería tras descuentos, en pesos enteros. Sin cafetería no se ofrece y el servidor la rechaza (`validateTipAmount`, en `createSale` y `closeTab`). Al dividir, cada quien sobre su parte. La pre-cuenta impresa usa la misma regla.
- **Confirmación** (`receipt-panel.tsx`): total cobrado, cambio en grande, ticket, WhatsApp (solo si el cliente tiene teléfono; `lib/sale-whatsapp.ts`) y "Nueva venta" con el foco. Escanear un producto también la cierra.

## Tienda en línea: portada, búsqueda y navegación (31/12/2026)

Fase 13 del rediseño (se adelantó a las fases del POS). La guía está en `docs/portada-tienda.md`.

- **Portada** (`components/publico/store-home.tsx`): producto estrella con "Lo quiero", tres datos, ¿Qué necesita hoy?, Para consentirlo hoy, Solo hay una, quiz y tarjeta. Abajo siguen ofertas, colección destacada y todo el catálogo.
- **Una sola página:** la URL decide si se ve portada, búsqueda o lista (`store-catalog.tsx`). Los enlaces y "atrás" cambian la URL sin recargar y el catálogo la vuelve a leer.
- **Navegación** (`store-nav.tsx`): barra de abajo en el celular; ya no hay menú ☰.
- **Agregado** (`added-sheet.tsx`): versión mínima; la fase 14 le pone la barra de envío gratis y una sugerencia.
- **Base de datos:** migración `20270122100000_tienda_portada` (`Product.tagline`, `Collection.showAsNeed`). Solo agrega columnas.
- **Al actualizar:** marcar destacados, escribir su frase y marcar las colecciones de "¿Qué necesita hoy?".

## Tienda en línea: producto, Agregado y carrito (31/12/2026)

Fase 14 del rediseño. Sin migraciones, variables, rutas públicas ni pasos manuales.

- **Ficha** (`store-product.tsx`): frase, nombre (`h1`), hasta 3 puntos y "Lo quiero · $X". Lo demás va plegado en `<details>`: "¿Le queda?" (o "Más detalles" si no hay talla, medidas ni mordida), "Entrega y pago" y "Cambios". La cantidad se cambia en el carrito.
- **Agregado y cajón** (`store-cart-panel.tsx`): un solo `<dialog>` en el marco de la tienda; se abre con `openCartPanel`. En celular es la hoja "Agregado"; en computadora, el cajón "Tu carrito", que también abre la píldora. Desde las tarjetas no se abre.
- **Carrito:** `/tienda/carrito`. "Pedir" lleva a la misma página con `?pedir=1` (entrega, pago, descuentos y datos), sin perder lo escrito al regresar. La fase 15 une esos pasos.
- **Partes compartidas** (`cart-parts.tsx`, `use-cart-items.ts`): barra de envío, productos y "Deshacer".
- **Envío** (`cartShipping` y `freeDeliveryProgress` en `lib/delivery-zones-shared.ts`): usan `deliveryFeeFor`, como el pedido. "Total con envío" solo si cuesta lo mismo en todas las zonas; la barra no sale sin envío gratis configurado o si alguna zona nunca es gratis.

## Tienda en línea: pedir en una página y estado del pedido (31/12/2026)

Fase 15 del rediseño. Sin migraciones, variables, rutas públicas ni pasos manuales.

- **Pedir** (`store-checkout.tsx`, `?pedir=1`): datos, resumen, pago y "Hacer pedido · $X" en una sola página; ya no hay "Revisar pedido". Entrega, zona, fecha y forma de pago solo salen si hay más de una opción.
- **Dirección** (`lib/delivery-address.ts`): "¿Cómo llegamos?" se guarda en el mismo campo que la calle ("Calle 1. Cómo llegar: portón verde"), 300 caracteres en total. Con sesión se llena con la dirección guardada.
- **Carrito sin terminar:** se respalda en cuanto hay nombre y teléfono válidos. El pedido espera ese guardado para no quedar "sin terminar".
- **Cupón:** plegado; `?cupon=CÓDIGO` en el enlace del carrito lo trae aplicado.
- **Estado del pedido** (`app/tienda/pedido/[token]/page.tsx`): la celebración vive en memoria (`order-celebration.ts`), así que sale una vez y no al recargar. "En camino" es el estado LISTO. "Te avisamos por WhatsApp" depende de `willSendWhatsApp`.
- **Puntos del pedido** (`orderEarnedPoints` en `lib/loyalty-points.ts`): los ya sumados si se cobró; si no, los que sumaría, con la misma cuenta que al cobrar.
- **Cancelado:** "No se te cobró nada" solo sin pago en línea o si venció; si pagó, dice qué pasa con su reembolso. "Volver a pedir" (`reorder-button.tsx`) llena el carrito y avisa lo que ya no está.

## Tienda en línea: tarjeta, entrar y términos (31/12/2026)

Fase 16 del rediseño. Sin migraciones, variables ni rutas públicas nuevas. Paso manual en Meta: actualizar la plantilla `tarjeta_lealtad`.

- **Tarjeta** (`app/lealtad/[code]/page.tsx`): saldo en pesos y QR, lo que falta para el siguiente premio, cupones con "Usar" (`/tienda/carrito?cupon=CÓDIGO`, solo los que sirven en la tienda) y "Así crece".
- **Premios** (`loyalty-rewards.tsx`): un solo componente para el registro y la tarjeta, así anuncian lo mismo.
- **Entrar** (`account-forms.tsx`): "Olvidé mi contraseña" abre WhatsApp para pedir el link de siempre. "Ver" en todas las contraseñas de la cuenta.
- **Términos:** cuatro datos de la configuración (`termsFacts`) y secciones en `<details>`, con el texto legal sin cambios. `#lealtad` abre su sección (`open-hash-section.tsx`).
- **Registros por confirmar** (`components/layout/web-signups.tsx`, `lib/web-signups.ts`): alerta en la barra de sesión con la misma consulta de los pedidos en línea. Confirmar activa el cupón y manda la tarjeta por WhatsApp. Ver `docs/cupones-tienda.md`.

## Tienda en línea: usar puntos en el carrito (31/12/2026)

Fase 17 del rediseño. Sin migraciones, variables, rutas públicas ni pasos manuales: usa lo que ya había en `lib/online-order-points.ts` (`OnlineOrder.pointsUsed`, movimientos con la nota "Pedido <folio>") y `POST /api/tienda/cupon` con `points: true`.

- **Franja** (`components/publico/points-strip.tsx`): interruptor en el carrito, el cajón y "Pedir". Cuántos puntos y por cuánto lo dice siempre el servidor. Lo elegido vive en memoria y empieza apagado.
- **Puntos o cupón:** un cupón que sí vale apaga los puntos y lo dice; uno que no sirve los deja. Encender los puntos quita el cupón.
- **Entrar:** `?volver=carrito` regresa al carrito y `?volver=pedir` a los datos del pedido.
- **En caja vale lo aceptado** (`acceptedOrderPoints` en `lib/online-order-price.ts`): los topes ya no se recalculan al cobrar. Si se quitan piezas, baja en proporción, a puntos enteros, y lo que sobra regresa.
- **Unir clientes** (`lib/customer-merge.ts`): el saldo para usar y sus movimientos pasan al que se queda. Antes se perdían.

## POS: apartados (31/12/2026)

Fase 6 del rediseño. Trae la migración `20270125100000_plazo_apartados`, que solo agrega `branches.layawayDays`. Sin variables ni pasos manuales.

- **Pantalla** (`components/pos/layaway-panel.tsx`): ocupa el lugar del cobro. El teclado es el mismo (`components/pos/cash-keypad.tsx`).
- **Plazo configurable:** el servidor pone la fecha con `layawayDays`. El navegador ya no manda plazo.
- **Cuenta mixta:** `isLayawayLine` decide qué se aparta (piezas de Pet Shop con existencias). Al terminar se quitan solo esas líneas y la cafetería sigue en la cuenta con su cliente.
- **Enter no aparta:** un lector de códigos termina en Enter y podía registrar un anticipo equivocado.
- **Ticket** en `/apartados/ticket/[orderId]`, solo con sesión de empleado.

## Barra de módulos y menú "Más" (31/12/2026)

Fase 7 del rediseño. Sin migraciones, variables, rutas públicas ni pasos manuales. Sustituye al menú ancho y a la barra de sesión oscura (`session-bar.tsx` ya no existe).

- **Barra** (`components/layout/sidebar.tsx`): un solo `<nav aria-label="Módulos">`; columna de 92 px desde `md` y cinco botones abajo en celular. Los módulos de la barra son `BAR_MODULES` (`lib/navigation.ts`), los que no piden ser administrador.
- **"Más"** (`nav-menus.tsx`): los demás módulos con candado y subsecciones, los atajos del POS (desde `lg`) y, en celular, Checklists y el empleado.
- **Caja:** punto si el turno pasó de `shiftWarnHours`, con el reloj del servidor. En el POS con la caja abierta, abre su menú; en otras pantallas lleva a `/caja`.
- **Pedidos:** contador en toda la app. En el POS con la caja abierta, abre el panel rápido; en otras pantallas lleva a `/pedidos`.
- **Cambiar de empleado:** avisa cuántas piezas se borran (`savedCartPieces`), también fuera del POS.
- **Cuentas en espera:** botón en el encabezado de la cuenta.
- **Módulo activo** (`--nav-active` en `lib/theme.ts`): miel, o la barra invertida si el acento se le parece.
- **Diálogos** `placement="nav"` (`components/ui/dialog.tsx`): menús pegados a la barra.
- `e2e/navegacion.spec.ts` recorre todas las rutas del menú a 390, 768 y 1180 px y falla si algo queda cortado.

## Caja, Pedidos, Apartados y Checklists (31/12/2026)

Fase 8 del rediseño. Solo presentación: sin migraciones, variables, rutas públicas, pasos manuales ni cambios en acciones o permisos.

- **Piezas comunes** (`components/layout/module-screen.tsx`): filtros arriba, lista a la izquierda y panel a la derecha; en celular el panel es otra pantalla con "Volver". Las clases viven en `module-classes.ts` para usarlas también en páginas del servidor. Compras y Reportes siguen con `SectionLinksNav`.
- **Panel abierto** (`usePanelSelection`): se recuerda por id, así la lista se actualiza sola sin cambiarlo ni perder lo que se escribe.
- **Diálogos** `placement="page"` (`components/ui/dialog.tsx`): conteo, movimiento de caja y abono a pantalla completa con teclado (`CashKeypad`, tecla izquierda configurable con `extra`).
- **Corte** (`close-shift-dialog.tsx`): contar, resultado y cerrada. `previewShiftClose` se pide solo después de registrar el conteo.
- **Pedidos** (`lib/order-board.ts`): orden y etiquetas. Una acción principal por estado; las demás son enlaces del panel.
- **Apartados:** abono en `layaway-payment-dialog.tsx`; recordatorio por WhatsApp en `layawayReminderHref`.
- **Fotos** de los artículos: `getPhotosByVariant` (`lib/pet-stock.ts`).
- **Checklists:** todas las listas en tablet; una a la vez en celular.
- `e2e/operacion-diaria.spec.ts` revisa que el conteo y el abono quepan a 1180×820 y 390×844, el corte ciego y las acciones de cada estado.

## Administración: menú, Resumen y Ajustes (31/12/2026)

Fase 9 del rediseño. Solo presentación: sin migraciones, variables, rutas públicas ni pasos manuales. Ninguna dirección cambió; la única nueva es `/administracion/ajustes`.

- **Navegación** (`lib/navigation.ts`, única fuente): `BAR_MODULES` al vender y `ADMIN_MODULES` en administración. Una sección nueva de Ajustes se agrega en `SETTINGS_GROUPS`, con palabras para el buscador; una pestaña que junta pantallas usa `children` (Mensajes, Opiniones).
- **Barra** (`components/layout/sidebar.tsx`): cambia de modo según la dirección (`isAdminArea`) y solo para administradores. "Vender" conserva el contador de pedidos nuevos. En celular lleva cinco módulos (`inMobileBar`); los demás salen de Resumen, en "Administrar".
- **Pestañas** (`section-nav.tsx`): `SectionLayout` + `SectionLinksNav` en Clientes, Compras, Descuentos, Reportes y Empleados. Las pantallas que son pestaña o sección de Ajustes no llevan migas (`isSectionPage`).
- **Resumen** (`app/administracion/page.tsx`): "Por atender" se arma en orden fijo y solo con lo pendiente. El detalle del stock bajo está en Compras.
- **Bitácora** (`components/administracion/audit-board.tsx`): filtros y entrada abierta (`?entrada=`) en la dirección. `auditDetail` (`lib/audit-shared.ts`) ordena el antes y después.
- Los atajos de teclado del POS están en el menú del empleado.
- Pruebas: `e2e/navegacion.spec.ts`, `e2e/resumen.spec.ts`, `e2e/ajustes-admin.spec.ts`, `e2e/bitacora.spec.ts` y `tests/unit/navigation-audit.test.ts`.

## Ventas, Clientes y Descuentos (01/01/2027)

Fase 10 del rediseño. Sin migraciones, variables, rutas públicas ni pasos manuales. Ninguna dirección cambió.

- **Lista con detalle en la dirección** (`components/layout/routed-split.tsx`): `RoutedSplit` + `PanelLink` + `RoutedPanel`. `/ventas?venta=ID` y `/clientes?cliente=ID` conservan filtros y desplazamiento; `/ventas/ID` y `/clientes/ID` muestran la misma pantalla. Pasar de un renglón a otro no suma historial: "Atrás" regresa a la lista.
- **Filtros:** `UrlSearch` si la lista la arma el servidor; `useUrlFilters` si ya está completa en el navegador.
- **Ventas** (`components/ventas/`): `sales-screen`, `sale-filters` y `sale-panel`. Devoluciones, vales y cuentas en espera solo se muestran si no están en cero. El filtro "Vale" ahora sí filtra.
- **Clientes** (`components/clientes/`): `customers-screen` y `customer-panel`. El total de puntos es guía: la ficha siempre desglosa Cafetería y Pet Shop. Lo de menos uso va plegado (`PanelDetails`).
- **Mensajes:** `message-card.tsx` enseña el texto que se manda; los contadores de las pestañas salen de `lib/customer-messages.ts`. Los ajustes de recordatorios se abren con "Editar mensajes" (`#ajustes-recordatorios`).
- **Promociones:** resumen en `lib/promo-summary.ts`. El interruptor usa `updateCombo`/`updatePromotion`, que reescriben todo el registro: hay que mandar los demás datos igual. Un paquete que ya no conviene se puede apagar, pero no encender.
- **Códigos:** de campaña, de empleados (categoría Empleado) y de clientes (se crean solos).
- Pruebas: `e2e/ventas-clientes-descuentos.spec.ts` y `tests/unit/promo-summary.test.ts`.

## Productos, Inventario, Compras y Empleados (01/01/2027)

Fase 11 del rediseño. Sin migraciones, variables, rutas públicas ni pasos manuales. Ninguna dirección cambió.

- **Productos** (`productos-workspace.tsx`): abre en "Todos". Las pastillas se arman en `lib/category-pills.ts` (vacías al final; Cafetería es una pastilla con sus categorías adentro). El producto abierto va en `?producto=ID`. Las existencias de la tarjeta salen de `lib/product-stock.ts`. Lo de menos uso está en `products-menu.tsx` ("Más opciones").
- **Aviso de datos faltantes:** `countCatalogIssues` cuenta productos distintos sin foto, descripción o costo; antes contaba pendientes.
- **Inventario** (`components/inventario/`): `inventory-screen` y `ingredient-panel`, con `?insumo=ID`. "Guardar conteo" usa el mismo ajuste manual de antes (motivo obligatorio). "Últimos movimientos" es solo lectura y toma su nombre de `lib/inventory-movements.ts`.
- **Compras** (`components/compras/`): `orders-screen` sirve a `/compras?orden=ID` y a `/compras/ID`. Las etiquetas "Por recibir", "Recibida" y "Recibida en parte" son solo texto (`enum-labels.ts`); los estados guardados no cambian.
- **Empleados:** lista y panel en `/empleados?empleado=ID`; `/empleados/ID` sigue siendo el formulario. La tarjeta, las sesiones y la verificación en dos pasos están en el panel.
- Pruebas: `e2e/inventario-compras.spec.ts`, `e2e/ajustes-admin.spec.ts` y `tests/unit/productos-inventario.test.ts`.

## Reportes (01/01/2027)

Fase 12 del rediseño. Solo presentación: sin migraciones, variables, rutas públicas ni pasos manuales. Ninguna dirección cambió.

- **Piezas** (`components/reportes/report-parts.tsx`): `ReportStat` (una sola `main` en miel), `ReportCard`, `ReportNotice` y `ScrollArea`, para lo que se desliza dentro de una tarjeta.
- **Periodo** (`lib/report-periods.ts` y `period-filter.tsx`): "30 días" es la dirección sin fechas, el mismo rango de `resolveDateRange`.
- **Utilidad:** vendido − sin costo registrado − costo = margen; margen − gastos = utilidad neta. "Registrar costos" abre Compras → Proveedores.
- **Horas pico** (`lib/peak-hours-shared.ts`): cada cuadro cuenta ventas del periodo; solo "Por semana" es promedio. Con menos de `MIN_SALES_FOR_STAFFING` (30) avisa y no dice dónde reforzar.
- **Gráficas** (`charts.tsx`): `description` es lo que oye un lector de pantalla; el mismo dato va en texto arriba.
- Pruebas: `e2e/reportes-pantallas.spec.ts` (periodo, resta, aviso, mapa en celular y accesibilidad de las nueve pantallas) y `tests/unit/report-periods.test.ts`.

## Cobro: puntos del cliente y confirmar con celular o QR (01/01/2027)

Última parte de la Fase 5 del rediseño. Sin migraciones, variables, rutas públicas ni pasos manuales. Biblioteca nueva: `jsqr` (lee el QR dentro de la página; se carga solo al abrir la cámara).

- **Franja de recompensas** (`components/pos/customer-rewards-strip.tsx`): arriba de las formas de pago, solo si el cliente tiene puntos o cupones. Un descuento a la vez; montos y motivos vienen de `previewPointsRedemption`. Con cupón del pedido en línea no sale.
- **Confirmar al cliente** (`components/pos/customer-confirm.tsx`, reglas en `lib/customer-confirm.ts`): ya no existe "Sí, es…". `customerVerified` cambia con su celular (últimos 10 dígitos) o el QR de su tarjeta. Ya cuentan como confirmados el elegido con su tarjeta, el recién creado y el que se buscó con su celular completo.
- **Cámara:** necesita HTTPS; en la IP local sale "No se pudo abrir la cámara" y queda el celular o el lector físico. Se apaga al leer, cancelar o salir. No guarda imágenes.
- **Lector físico:** mientras se confirma, `data-lector-tarjeta` en `<body>` calla a `use-barcode-scanner.ts` para no agregar productos.
- **Registro en línea:** en Caja se confirma escribiendo su celular; al coincidir se activa su cupón de bienvenida. La tarjeta sola no confirma el teléfono.
- Al poner o quitar un descuento se borra lo recibido. El buscador de clientes solo enseña la terminación del celular.
- Pruebas: `e2e/puntos-qr.spec.ts` (con cámara simulada) y `tests/unit/customer-confirm.test.ts`.
