# Entregas programadas

Cada zona de envío puede tener **días de reparto**. Cuando los tiene, el cliente elige qué día recibe su pedido. La tienda ve la fecha, arma la hoja de ruta del día y, si no pudo entregar, lo marca con el motivo y lo reprograma.

## Configurar (Administración → Configuración → Envíos)

- **Días de reparto de cada zona.** Se marcan al editar la zona: lunes a domingo.
  - Sin días, la zona funciona como antes: no se pide fecha y se entrega en cuanto el pedido está listo.
- **Horarios de entrega** (opcional, hasta 8). Valen para todos los días de reparto de la zona. Hoy solo se ofrecen los que no han empezado.
- **Dónde se entrega.** En el domicilio del cliente, en **puntos de entrega** (hasta 10, uno por renglón) o en los dos.
- **Entregar el mismo día si piden antes de HH:MM.** Por omisión está activo, a las 12:00.
  - Antes de esa hora, la primera fecha que se ofrece es hoy, si la zona reparte hoy.
  - Después de esa hora, o con la casilla apagada, la primera fecha es el siguiente día de reparto.
- Los cambios quedan en la Bitácora, como el resto de Envíos.

## Lo que ve el cliente

- **Al pedir va por pasos:** Entrega → Tus datos → Pago. Cada respuesta cierra las demás opciones y muestra la siguiente pregunta; "Cambiar" las vuelve a abrir. Si no hay nada que elegir, no hay paso de Entrega.
  - "Atrás" regresa un paso con todo lo escrito, y recargar no lo borra (se guarda solo en esa pestaña).
  - Orden de las preguntas: recoger o envío, zona, domicilio o punto, día y hora.
- **Día:** en una zona con días aparece "¿Qué día te lo llevamos?", con los próximos 6 días de reparto dentro de 14 días ("Mañana · viernes 25 de diciembre", "Lunes · 28 de diciembre"…). Es obligatorio elegir uno.
- **Al confirmar:** dice "Llega el …".
- **En la página de su pedido:** ve "Llega el …" mientras el pedido está abierto.
  - Si la tienda marcó que no se pudo entregar, ve "No pudimos entregar tu pedido: motivo" y que le escribirán para acordar otro día.
- **El servidor revisa la fecha** (`placeOnlineOrder`). Si el día ya no está disponible, por ejemplo porque pasó la hora límite mientras pedía, el pedido no se crea y el cliente ve cuál es el próximo día de entrega.

## Pedidos en línea (quien vende)

- **Cada pedido muestra qué día se entrega.** Si la fecha ya pasó y sigue abierto, dice "Atrasado" y sube en la lista; primero van los que no se pudieron entregar.
- **No se pudo entregar:** solo en pedidos con envío que ya están listos.
  - Se elige un motivo frecuente (no había nadie, no contestó, no se encontró la dirección, pidió cambiar el día) o se escribe otro.
  - El pedido sigue abierto con sus piezas apartadas y se cuenta el intento.
  - El botón de WhatsApp cambia a "Acordar otro día por WhatsApp", con el mensaje ya escrito.
- **Cambiar día** (**Elegir otro día** si no se pudo entregar): cualquier día de hoy a 14 días. Se usa la fecha acordada con el cliente, aunque no sea día de reparto de la zona.
  - Reprogramar quita el aviso de "no se pudo entregar". Los intentos fallidos siguen a la vista.
- **Permiso:** las tres acciones usan el permiso de vender (VENTA_REALIZAR), como marcar listo.

## Hoja de ruta (`/pedidos/ruta`)

- Se abre con el botón "Hoja de ruta", arriba en Pedidos en línea.
- **Contenido:** los pedidos con envío abiertos del día, agrupados por zona. Cada parada trae folio, nombre, dirección, teléfono, piezas, notas y cuánto cobrar. Cada zona tiene su total.
- **Navegación:** día anterior, hoy y día siguiente, hasta 14 días adelante. Botón **Imprimir** para el repartidor.
- **Solo en la hoja de hoy,** y sin imprimirse, aparecen también:
  - los pedidos de días anteriores que siguen abiertos;
  - los pedidos sin fecha, de zonas sin días de reparto.

## Técnico

- **Puntos y horarios** (migración `20270126100000_tienda_compra_guiada`): `DeliveryZone.homeDelivery`, `deliveryPoints`, `timeSlots` ("10:00-12:00") y `OnlineOrder.deliveryPoint`, `deliveryTime`. En un punto, la dirección del pedido es "Punto de entrega: …" y no se guarda como domicilio del cliente.
- **Pantalla:** `components/publico/store-checkout.tsx`, `checkout-choice.tsx` y `checkout-draft.ts`.
- **Esquema** (migración `20261227100000_entregas_programadas`):
  - `DeliveryZone.deliveryDays Int[]`, con 0 = domingo;
  - `Branch.storeDeliveryCutoff` ("HH:MM", o null para nunca el mismo día);
  - en `OnlineOrder`: `deliveryDate` ("YYYY-MM-DD" en la zona horaria del negocio, con índice), `deliveryAttempts`, `deliveryFailedAt` y `deliveryFailReason`.
- **Lógica pura:** `lib/delivery-schedule-shared.ts` (fechas disponibles, textos, motivos). Sus pruebas están en `tests/unit/entregas-programadas.test.ts`.
- **Reloj del negocio:** `lib/delivery-schedule.ts`. Hoja de ruta: `lib/route-sheet.ts`.
- **Acciones:** `markOnlineOrderDeliveryFailed` y `rescheduleOnlineOrderDelivery`, en `actions/online-orders.ts`.
- **e2e:** `e2e/entregas-programadas.spec.ts` y `e2e/compra-guiada.spec.ts`.
