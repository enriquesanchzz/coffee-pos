# Analítica de la tienda en línea

**Reportes → Tienda en línea** (`/reportes/tienda`) responde cuatro preguntas sobre la tienda:

- cuánta gente entra;
- de dónde llega;
- qué productos ven y no compran;
- qué buscan y no encuentran.

Es analítica propia: no usa Google Analytics ni servicios de terceros. La ve quien tiene el permiso de Estadísticas.

## Qué muestra

Puedes ver los últimos 7, 30 o 90 días.

- **Resumen:**
  - **Visitas** a la tienda.
  - **Visitantes:** navegadores distintos.
  - **Pedidos:** sin contar los cancelados.
  - **Conversión:** qué porcentaje de las visitas terminó en un pedido.
- **Visitas por día.**
- **De dónde llegan:**
  - Las fuentes son Google, Instagram, Facebook, WhatsApp, TikTok, Directo, o el sitio que mandó a la persona.
  - Cada fuente trae sus pedidos y su conversión.
  - Para medir un link que compartes, agrégale `?utm_source=nombre`. Por ejemplo, `patadeperro.club/tienda?utm_source=volante` en un volante, o `?utm_source=whatsapp` en tus estados. Así aparece con ese nombre.
- **Embudo por producto:**
  - **Vistas:** cuántas visitas abrieron la ficha del producto.
  - **Carrito:** cuántas visitas lo agregaron.
  - **Pedidos:** pedidos reales que lo incluyen.
  - Avisos:
    - *Lo ven y no lo agregan* (10 vistas o más y ningún carrito): revisa precio, fotos o descripción.
    - *Lo agregan y no lo piden* (3 carritos o más y ningún pedido): revisa costo de envío o existencias.
- **Búsquedas sin resultado:**
  - Es lo que la gente buscó y no encontró.
  - Puede ser un producto que falta en el catálogo, o un nombre que la gente escribe distinto. En ese caso, ponlo en la descripción del producto.
- **Lo más buscado.**

## Qué se guarda y qué no

Todo es anónimo:

- El navegador guarda un número al azar por visitante (`localStorage`) y otro por visita (`sessionStorage`).
- No se guarda IP, nombre, teléfono ni cuenta del cliente.
- Cada visita cuenta una sola vez una ficha, un carrito o una búsqueda. Recargar la página no infla los números.
- Solo cuenta lo que entra desde internet (la puerta pública). Lo que se abre en la red del café no cuenta.
- No se cuentan:
  - robots;
  - vistas previas de links (WhatsApp, Facebook);
  - navegadores con "No rastrear" o Global Privacy Control.
- Los eventos se borran solos a los 400 días.
- El aviso de privacidad (`/privacidad`) lo explica en "Datos en tu navegador".

## Técnico

- **Modelo:** `StoreEvent` (`store_events`), con los tipos VISITA, VISTA_PRODUCTO, AGREGAR_CARRITO, BUSQUEDA y PEDIDO. Migración `20261224120000_analitica_tienda`.
- **Navegador:** `components/publico/store-analytics.tsx`.
  - `StoreVisitTracker` está en `StoreShell` y cuenta la visita y su fuente.
  - `ProductViewTracker` va en la ficha del producto.
  - `trackStoreEvent` se llama desde:
    - el carrito (`useStoreCart.add`);
    - la búsqueda del catálogo: se manda 1.2 s después de dejar de escribir, o al salir del catálogo;
    - el pedido enviado.
- **Ruta:** `POST /api/tienda/evento`.
  - Está en la lista de la puerta pública (`server.js`).
  - Siempre responde 204.
  - Tope de 240 eventos por minuto por conexión.
- **Servidor:** `lib/store-analytics.ts`.
  - `recordStoreEvent` valida y quita duplicados. Un PEDIDO solo se acepta con el enlace de un pedido hecho en los últimos 30 minutos.
  - `getStoreAnalytics` arma el reporte. Los pedidos del embudo y del resumen salen de `online_orders`, no del navegador.
  - `pruneStoreEvents` corre una vez al día en la tarea de fondo (`lib/whatsapp-scheduler.ts`).
- **Reglas sin base de datos** (`lib/store-analytics-shared.ts`): `classifySource`, `isBotUserAgent`, `buildFunnel` y `normalizeQuery`.
- **Pruebas:** `tests/unit/analitica-tienda.test.ts` y `e2e/analitica-tienda.spec.ts`.
