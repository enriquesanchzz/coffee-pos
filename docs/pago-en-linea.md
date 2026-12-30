# Pago en línea con Clip

El cliente de la tienda elige: pagar al recibir, como siempre, o **en línea con tarjeta**. Si paga en línea, lo hace en la página de Clip; los datos de su tarjeta nunca pasan por este sistema.

Viene **apagado**. Al publicarlo no cambia nada hasta que se active en Configuración.

## Activarlo

1. En el panel de Clip: **Panel de Desarrollador → Crear credencial**. Copia la clave API y la clave secreta de **producción** (las que empiezan con `test_` no sirven aquí).
2. En Windows, agrega `api/tienda/clip` al `path` de `C:\PataDePerro\tunel\config.yml` y reinicia la tarea `PataDePerro-Tunel`. Sin esto también funciona, pero el sistema se entera del pago hasta que el cliente regresa a su pedido, o en un minuto.
3. **Configuración → Pago en línea:** pega las claves, guarda y toca *Probar conexión*. No cobra nada.
4. Marca *Ofrecer pago en línea en la tienda* y guarda.
5. Haz **una compra real de poco monto** y cancélala desde Pedidos en línea para comprobar el reembolso. Clip no tiene modo de prueba para esta página de pago, así que esta es la única prueba completa.

Las claves se guardan cifradas con `SESSION_SECRET`. Si esa variable cambia, hay que escribirlas otra vez.

## Cómo funciona

- **30 minutos para pagar.** Mientras tanto sus piezas quedan apartadas. Si no paga, el pedido se cancela solo, no se le cobra y las piezas vuelven a la tienda.
- **No lo prepares hasta que diga "Pagado en línea".** Los que esperan pago están en *Pedidos en línea → Pagos en línea*, no en *Por atender*. El WhatsApp, el Slack y el aviso en el POS salen cuando el pago se confirma.
- **Al entregar:** *Entregar en caja* carga el pedido con su pago ya aplicado. La venta queda registrada con un vale por lo pagado y no se cobra de nuevo; si alguien quita ese pago, la caja no deja cobrar.
- **Hoja de ruta:** en vez de "Cobrar $…" dice "Ya pagó en línea".
- **Solo tarjeta.** Sin OXXO ni efectivo: tardan en confirmarse y no se pueden reembolsar por aquí.

## Reembolsos

Al cancelar un pedido pagado, el sistema le pide a Clip el reembolso completo a la misma tarjeta. Pide el mismo permiso que anular una venta.

Clip solo reembolsa si **las ventas de ese día alcanzan** para cubrirlo, y hasta 180 días después del pago. Si no se puede:

- El pedido queda cancelado y aparece en *Pagos en línea* como **Falta reembolsar**. Ahí se reintenta.
- Si lo haces desde el panel de Clip, toca **Ya lo reembolsé en Clip** para cerrarlo.
- **"No sabemos si Clip hizo el reembolso"**: Clip no contestó. Revisa tu panel antes de marcarlo a mano.

Si un pedido ya se entregó y se cobró, primero se anula la venta (Ventas) y luego se reembolsa en *Pagos en línea*. Una devolución de piezas sigue el camino normal de Devoluciones.

## Conciliación

El pago cuenta como tarjeta **el día en que se pagó**, no el de la entrega, y el reembolso se resta el día en que se hizo. La comisión de Clip se captura como la de la terminal.

## Técnico

- **Regla de oro:** un pago solo se da por bueno cuando el servidor le pregunta a Clip (`GET /v2/checkout/{id}`) y coinciden monto, moneda y folio. El aviso de Clip no va firmado, así que solo dispara esa consulta.
- **Quién pregunta:** el aviso (`POST /api/tienda/clip`), la página del pedido y una tarea de cada minuto (`lib/online-payments-scheduler.ts`; se apaga con `ONLINE_PAYMENTS_SCHEDULER=off`).
- **Si Clip no contesta**, las piezas se liberan 2 horas después de vencer y el pago se sigue revisando 7 días. Uno que entre tarde queda como *Falta reembolsar*.
- **Archivos:** `lib/clip.ts` (API y claves), `lib/online-payments.ts` (reglas), `lib/online-payments-shared.ts` (sin base ni red), `actions/clip.ts`.
- **Base de datos:** migración `20270117100000_pago_en_linea_clip`: tablas `online_payments` y `clip_config`, y el estado `POR_PAGAR` del pedido. Solo agrega.
- **Regresar a la versión anterior:** antes apágalo y termina los pedidos pagados. La versión anterior no sabe que ya se pagaron y los cobraría en caja.
- **Dato que sale a Clip:** folio y monto. Ni nombre ni teléfono del cliente.
- **Pruebas:** `tests/unit/online-payments.test.ts` y `e2e/pago-en-linea.spec.ts`, contra un simulador (`CLIP_API_BASE`).
