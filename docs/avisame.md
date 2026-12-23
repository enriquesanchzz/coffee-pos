# Avísame cuando llegue

Funciona en la tienda en línea. Cuando una opción de un producto está agotada, en lugar de "Agotado" el cliente ve el botón **Avísame cuando llegue**. Deja su nombre y su WhatsApp, y acepta que se le escriba para ese aviso. Si tiene sesión en la tienda, sus datos ya vienen llenos.

Cuando vuelve a haber existencia de esa opción, se le avisa de una de dos formas:

- **Automático:** si WhatsApp está conectado y el aviso "Avísame cuando llegue" está encendido (Administración → WhatsApp → Avisos automáticos; viene encendido), el mensaje sale solo.
  - Sale en cuanto hay existencia: el sistema revisa cada minuto, de 9 a 20 h.
  - Lo que se pidió en la noche sale a las 9.
  - Para no esperar, en Clientes → Avísame está **Mandar avisos por WhatsApp ahora**.
- **A mano:** en **Clientes → Avísame → Ya llegó** está cada cliente con su mensaje listo. Al dar clic en **Avisar por WhatsApp** se abre el chat y el aviso queda como enviado.
  - **Quitar** lo saca sin mandarlo; por ejemplo, si ya lo compró en caja o el número está mal.
  - Si el envío automático falló (por ejemplo, el número no tiene WhatsApp), el aviso queda aquí para mandarlo a mano y no se vuelve a intentar solo.

Cada aviso se manda una sola vez.

## Plantilla de WhatsApp

Para el envío automático hay que dar de alta en Meta la plantilla **aviso_existencia** (categoría Utilidad). Su texto está en Administración → WhatsApp, junto con las demás. Mientras Meta no la apruebe, el envío falla y los avisos quedan para mandarse a mano.

## Esperando existencia

Esta tarjeta muestra cuántas personas esperan cada opción agotada, con lo más pedido arriba. Sirve para decidir qué resurtir primero.

## Resultados

La tarjeta **Resultados** cuenta los avisos mandados en los últimos 90 días y cuántos de esos clientes compraron esa opción en los 14 días siguientes. Cuenta tanto los pedidos en línea con el mismo teléfono como las compras en caja del mismo cliente. También muestra cuánto vendieron.

## Protecciones

- Solo se acepta en opciones agotadas de productos que están en la tienda.
- No se duplica: el mismo teléfono en la misma opción guarda un solo aviso.
- Límites:
  - un máximo de 10 avisos esperando por teléfono;
  - un límite de envíos por hora y por conexión;
  - un campo trampa para bots.
- El aviso se liga al cliente si tiene sesión en la tienda o si su teléfono ya está registrado. Así aparece en su ficha (Mensajes) cuando sale por WhatsApp.

## Código

- `lib/stock-alerts.ts`: alta, tablero, envío automático y resultados.
- `lib/stock-alerts-shared.ts`: validación, mensaje, horario y resultados. Sus pruebas unitarias están en `tests/unit/avisame.test.ts`.
- `app/api/tienda/avisame/route.ts`: ruta pública, permitida en `server.js`.
- `components/publico/stock-alert-form.tsx`: el formulario en la tienda.
- `app/clientes/avisame/page.tsx`: la pantalla del personal.
- `actions/stock-alerts.ts`: las acciones del personal.
- `StockAlert` (tabla `stock_alerts`), `WhatsAppConfig.sendStockAlerts` y el tipo `AVISO_EXISTENCIA`.
- Pruebas de navegador: `e2e/avisame.spec.ts` y `e2e/whatsapp.spec.ts`.
