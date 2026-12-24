# Kits por componentes

Un **kit** es un producto de Pet Shop con su propio nombre, precio, foto y código de barras, armado con piezas que ya se venden. Por ejemplo: "Kit de paseo" = 2 collares y 1 correa por $400.

No tiene inventario propio:

- **Al venderse, descuenta cada pieza.** 1 kit son 2 collares y 1 correa menos.
- **Hay tantos kits como alcancen sus piezas.** Cuenta la pieza que alcance para menos. Con 5 collares y 2 correas alcanza para 2 kits.

No se cuenta, no se recibe en Compras y no se le hace entrada de mercancía: eso se hace con las piezas.

## Dónde

**Productos → Pet Shop → Kits** (`/productos/kits`). Lo usa Administración con el permiso de modificar productos.

- **Nuevo kit:** nombre, categoría de Pet Shop, precio, piezas con su cantidad y si se muestra en la tienda en línea.
  - Mientras lo armas dice cuánto costarían las piezas sueltas y cuánto ahorra el cliente.
- **La lista** muestra:
  - qué trae cada kit;
  - el ahorro contra comprar las piezas sueltas;
  - para cuántos kits alcanza;
  - el costo, que es la suma del costo de proveedor de sus piezas;
  - el margen;
  - la etiqueta "Sin piezas" cuando no alcanza para ninguno.
- **Desactivar o reactivar:** deja de venderse en caja y en la tienda. Las ventas pasadas no cambian.
- **Foto, descripción y código de barras:** se ponen en Productos, como en cualquier producto.
- Crear y cambiar un kit queda en la Bitácora ("Cambió un producto").

## Reglas

- **Piezas válidas:** productos de Pet Shop de reventa, activos, con inventario propio, que no sean kit (no hay kits dentro de kits).
- **Cantidad:** de 1 a 20 de cada pieza, hasta 10 piezas distintas y al menos 2 piezas en total.
- **Borrar un producto que es pieza de un kit:** se archiva en lugar de borrarse, para no romper el kit.

## Cómo se comporta

- **Caja:**
  - El kit aparece como cualquier producto, con su existencia calculada.
  - Al cobrarlo se revisan los faltantes de cada pieza, sumando las que se lleven sueltas en la misma cuenta.
  - Anular la venta o devolver el kit regresa las piezas al inventario, o las manda a merma si se marcan como dañadas.
- **Tienda en línea:**
  - Se ve como un producto más, con la sección "Este kit trae".
  - Un pedido con un kit **aparta sus piezas**: la pieza suelta también baja en la tienda y en caja.
  - Si un carrito lleva el kit y además piezas sueltas (o dos kits con la misma pieza), se revisa la suma por pieza.
- **Reportes:** el costo del kit es la suma del costo de sus piezas. Si alguna no tiene costo de proveedor, la venta queda sin costo.
- **Calidad del catálogo:** avisa si un kit visible en la tienda no tiene piezas para armarse.
- **No disponible:**
  - **Apartados:** los kits no se apartan.
  - **"Avísame cuando llegue":** reponer una pieza no avisa a quien espera el kit.

## Técnico

- **Modelo:** `Product.isKit` y `KitComponent` (kit, pieza, cantidad). Migración `20261230100000_kits`.
- **Reglas puras:** `lib/kits-shared.ts` (validar piezas, cuántos alcanzan, ahorro, demanda por pieza). Pruebas en `tests/unit/kits.test.ts`.
- **Lectura y acciones:**
  - `lib/kit-pieces.ts`: piezas de un kit, sin dependencias, para la tienda y la caja.
  - `lib/kits.ts`: lista y opciones de la pantalla.
  - `actions/kits.ts`: `saveKit` y `setKitActive`.
- **Caja:** `resolveSaleItems` en `actions/pos.ts` abre el kit en sus piezas. Faltantes, anulación y devolución usan ese cálculo.
- **Tienda** (`lib/online-store.ts`):
  - `STORE_VARIANT_WHERE` acepta kits con piezas.
  - `storeAvailability` calcula la existencia de un kit desde sus piezas.
  - `reservedByVariant` cuenta los kits pedidos como piezas apartadas.
- **Otros:**
  - `ensurePetStockItems` no crea artículo de inventario para kits.
  - `lib/catalog.ts` da la existencia del kit en el POS.
- **e2e:** `e2e/kits.spec.ts`.
