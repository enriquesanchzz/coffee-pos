# Carritos sin terminar

El carrito de la tienda en línea vive en el navegador del cliente. Cuando el cliente llega a **Revisar pedido** con su nombre y teléfono, el carrito se guarda en el sistema. Junto al teléfono se le avisa: "Al revisar tu pedido guardamos tu carrito con este número, por si no lo terminas."

Si no manda el pedido, a las **3 horas** aparece en **Clientes → Carritos** y ahí se queda hasta 7 días. Si después pide con ese mismo teléfono, sale solo de la lista.

## Recordarle

El mensaje dice qué dejó y trae un link (`/tienda/carrito?recuperar=…`) que le devuelve su carrito, aunque lo abra en otro celular. Hay dos formas de mandarlo:

- **A mano:** en Clientes → Carritos, **Recordar por WhatsApp** abre el chat con el mensaje listo, y el carrito queda como recordado.
  - **Quitar** lo saca sin mandarlo.
  - La lista indica cuando el cliente no ha aceptado recibir WhatsApp. En ese caso, conviene preguntarle antes o no mandárselo.
- **Automático:** para encenderlo ve a Administración → WhatsApp → **Carritos sin terminar**; viene apagado porque es de marketing.
  - Solo llega a clientes que **aceptaron recibir WhatsApp**.
  - Sale de 9 a 20 h, una sola vez por carrito.
  - Si falla, el carrito queda en la lista para mandarlo a mano.
  - Para no esperar, en Clientes → Carritos está **Mandar recordatorios por WhatsApp ahora**.
  - Antes hay que dar de alta en Meta la plantilla **carrito_pendiente** (categoría Marketing). Su texto está en Administración → WhatsApp.

## Resultados

La tarjeta **Resultados** cuenta los carritos recordados en los últimos 90 días y cuántos de esos clientes hicieron un pedido en línea en los **7 días** siguientes. También muestra cuánto pidieron.

## Código

- `lib/saved-carts.ts`: guardado, lista, envío automático y resultados.
- `lib/saved-carts-shared.ts`: limpieza de líneas, mensaje, horario y resultados. Sus pruebas unitarias están en `tests/unit/carritos.test.ts`.
- `app/api/tienda/carrito/route.ts`:
  - `POST` guarda el carrito.
  - `GET ?recuperar=<token>` regresa sus líneas.
- `components/publico/store-checkout.tsx`: guarda al revisar y recupera con el link.
- `app/api/tienda/pedido/route.ts`: al pedir, marca sus carritos como pedidos.
- `app/clientes/carritos/page.tsx` y `actions/saved-carts.ts`: la pantalla y las acciones del personal.
- `SavedCart` (tabla `saved_carts`), `WhatsAppConfig.sendAbandonedCarts` y el tipo `CARRITO_PENDIENTE`.
- Pruebas de navegador: `e2e/carritos.spec.ts` y `e2e/whatsapp.spec.ts`.
