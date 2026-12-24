# Buzón de quejas y sugerencias

Los clientes escriben quejas, sugerencias o felicitaciones desde la tienda y el equipo las atiende en **Clientes → Buzón**.

## Para el cliente: `/tienda/buzon`

Se llega con el link **"Quejas y sugerencias"** que está al pie de todas las páginas para clientes (tienda, tarjeta, registro, aviso de privacidad). Funciona aunque la tienda en línea esté apagada.

El cliente llena:
- **Qué quiere decir:** queja, sugerencia o felicitación.
- **De qué se trata:** tienda en línea, cafetería, pet shop, entrega o recolección, atención del personal u otro.
- **Su mensaje:** de 10 a 1000 letras.
- **Número de pedido:** opcional.
- **"Quiero que me respondan por WhatsApp":** si lo marca, deja nombre y WhatsApp. Si no, el mensaje llega anónimo. Si tiene sesión en su cuenta, el nombre y el teléfono ya vienen llenos.

Protecciones contra abuso:
- campo trampa para bots;
- máximo 5 mensajes por hora desde una misma conexión y 100 por hora en total.

Si el teléfono es de un cliente registrado, el mensaje se liga a su ficha.

## Aviso al equipo

- Si Slack está conectado (Configuración → Slack), llega un mensaje al canal con el tipo, el tema, quién lo escribió y el texto.
- En **Administración → Resumen** aparece una tarjeta con los mensajes nuevos y las quejas sin resolver, con el botón **Ver buzón**.

## Atender: Clientes → Buzón

- **Filtros:** Por atender (nuevos y en proceso), Nuevos, En proceso, Resueltos y Todos.
- **Responder por WhatsApp:** abre WhatsApp con un saludo según el tipo de mensaje. Solo aparece si el cliente dejó su WhatsApp.
- **Estados:**
  - **En proceso:** ya alguien lo está viendo.
  - **Marcar resuelto:** pide anotar en **Qué se hizo**. Guarda quién lo resolvió y cuándo.
  - **Reabrir:** regresa un mensaje resuelto a "En proceso".
- Si hay quejas sin resolver, se muestra un aviso arriba.

## Técnico

- **Modelo:** `Feedback` (tabla `feedback`), migración `20270101100000_buzon`.
- **Reglas puras:** `lib/feedback-shared.ts` (validación, etiquetas, texto de respuesta, conteos). Pruebas en `tests/unit/buzon.test.ts`.
- **Servidor:** `lib/feedback.ts` (guardar con límite, aviso a Slack, lista, conteo para el Resumen).
- **Rutas y acciones:**
  - `app/api/tienda/buzon/route.ts`, permitida en la puerta pública de `server.js`;
  - `actions/feedback.ts`, que pide rol de administrador.
- **Páginas:** `app/tienda/buzon/page.tsx` y `app/clientes/buzon/page.tsx`.
- **e2e:** `e2e/buzon.spec.ts`. Prueba la puerta pública, Slack simulado, el campo trampa y el ciclo de atención.
