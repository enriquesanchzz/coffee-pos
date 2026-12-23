# Encuesta después de la entrega y opiniones en la tienda

Sirve para dos cosas:

- **Clientes:** confianza para comprar, porque ven estrellas y opiniones de quien ya lo compró.
- **Negocio:** detectar problemas, porque las calificaciones bajas quedan por atender.

## Para el cliente

- **La encuesta:**
  - Aparece en la página de su pedido (`/tienda/pedido/<token>`, sección "¿Cómo te fue?") cuando el pedido ya se entregó, es decir, cuando se cobró en caja.
  - Se puede contestar hasta 60 días después.
- **Qué contesta:**
  - Califica el pedido de 1 a 5 estrellas, con un comentario opcional.
  - Si quiere, califica cada producto y deja su opinión.
- **Límite:** una sola vez por pedido.
- **Qué se publica:**
  - En la tienda se muestra el nombre de pila con la inicial del apellido ("Carla G."). El formulario lo explica.
  - Las opiniones de solo estrellas se publican solas.
  - Las que traen comentario esperan a que Administración las revise.
- **Dónde se ve:**
  - **Ficha del producto:** promedio, número de opiniones y las 10 más recientes con comentario.
  - **Datos para Google:** `aggregateRating`, para que el producto pueda salir con estrellas en los resultados.
  - **Tarjetas del catálogo:** el promedio con el número de opiniones.

## WhatsApp (opcional)

En **Configuración → WhatsApp → Encuesta después de la entrega** se puede encender el envío automático del link de la encuesta.

- **Cuándo sale:**
  - unas 20 horas después de entregar, solo para pedidos entregados en los últimos 7 días;
  - de 9 a 20 h, como los carritos;
  - una sola vez por pedido;
  - nunca si ya contestó.
- **A quién:** solo a clientes que aceptaron recibir WhatsApp. Meta trata las encuestas como marketing.
- **Antes de encenderlo:** dar de alta en Meta la plantilla **encuesta_pedido** (categoría Marketing). Su texto está en Configuración → WhatsApp.

## Para Administración: Clientes → Opiniones

- **Resumen de 90 días:** calificación promedio, encuestas contestadas y porcentaje de respuesta sobre los pedidos entregados.
- **Por atender:** pedidos calificados con 3 estrellas o menos.
  - Trae el link para escribirle por WhatsApp con un mensaje listo.
  - "Marcar atendida" guarda una nota de qué se hizo.
- **Opiniones por revisar:** las que traen comentario. Se pueden publicar u ocultar.
- **Recientes:** las publicadas u ocultas, para cambiar de opinión después.

## Técnico

- **Modelos:** `OrderSurvey` (una por pedido) y `ProductReview` (una por pedido y producto), con `ReviewStatus` PENDIENTE, PUBLICADA u OCULTA.
- **WhatsApp:** `WhatsAppConfig.sendSurveys` (apagado de fábrica) y el tipo `ENCUESTA_PEDIDO`.
- **Migración:** `20261224150000_encuesta_opiniones`.
- **Reglas:** `lib/reviews-shared.ts` (validación, nombre público, resumen de estrellas).
- **Servidor:** `lib/reviews.ts` (encuesta, opiniones de la ficha, envío por WhatsApp, tablero de Administración). Las acciones están en `actions/reviews.ts`.
- **Ruta pública:** `POST /api/tienda/encuesta`, en la puerta pública (`server.js`). El token del pedido es la llave.
- **Tarea de fondo:** `processOrderSurveys` en `lib/whatsapp-scheduler.ts`.
- **Pruebas:** `tests/unit/opiniones.test.ts` y `e2e/opiniones.spec.ts`.
