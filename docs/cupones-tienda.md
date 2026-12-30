# Cupones en la tienda en línea

El cliente usa **un** cupón o código al pedir en `/tienda/carrito`, y paga exactamente ese total: en línea o al recibir.

## Para el cliente

- **Con su cuenta abierta** ve "Tus descuentos" y elige uno. Los cupones de Cafetería no salen: la tienda solo vende Pet Shop.
- **Sin sesión** hay un enlace para entrar, y regresa a su carrito como lo dejó.
- **"¿Tienes un código?"** es para códigos generales, con o sin cuenta.
- Si el cupón deja de valer antes de enviar el pedido, se le avisa y ve el total nuevo. Nada se envía hasta que lo confirma.

## Reglas

- Son las mismas de la caja; hay una sola regla en `lib/discount-rules.ts`.
- **Un cupón nunca descuenta el envío**, tampoco en caja. El envío gratis se mide antes del descuento.
- **Una pieza en oferta relámpago o con precio promocional** no recibe el cupón en la tienda.
- **Un cupón personal** exige la sesión de su dueño. Su teléfono solo no basta, y el pedido queda a su nombre.
- Adivinar códigos se bloquea por conexión, con los intentos y minutos de Configuración → Seguridad.

## Qué pasa con el cupón

| Momento | Cupón personal de un uso |
|---|---|
| Hace el pedido | Queda apartado: no sirve en otro pedido ni en caja |
| Se cancela, o vence su pago en línea | Vuelve a estar disponible |
| Se cobra en caja | Ya viene aplicado; no se valida ni se gasta otra vez, aunque haya vencido |
| Se anula la venta | Vuelve a estar disponible, como hoy |

## En caja

- El pedido trae su descuento y **no admite otro** (ni código, ni manual, ni puntos).
- Se cobra al precio que el cliente aceptó, aunque el producto haya bajado. Un pedido sin cupón sigue como antes: el precio más bajo de los dos.
- Si quitas piezas, se descuenta la parte de las que se quedan. Lo que agregues va a precio normal.

## Cupón de bienvenida

- Todo cupón de bienvenida nuevo nace **inactivo** y se activa con la **primera venta completada** del cliente. Un pedido en línea cuenta al cobrarse en caja.
- Los días de vigencia corren desde que se activa.
- Confirmar el teléfono en caja ya no lo activa.
- Si se anula esa venta (o se devuelve completa) y el cupón no se ha usado, vuelve a esperar, salvo que el cliente tenga otra compra.
- Al activarse se avisa una vez por WhatsApp, solo a quien aceptó recibirlos. Usa la plantilla `tarjeta_bienvenida`, que ya existe.
- Los cupones que ya estaban activos no cambian.

## Técnico

- **Base de datos:** migración `20270119100000_cupon_pedido_en_linea`. Solo agrega: `online_orders.discountCodeId` y `discountTotal`; `discount_codes.awaitsFirstSale` y `activatedBySaleId`.
- **A mano en Windows:** agregar `api/tienda/cupon` al `path` de `C:\PataDePerro\tunel\config.yml` y reiniciar la tarea `PataDePerro-Tunel`. Sin esto, los descuentos no se calculan desde internet; lo demás funciona.
- **Regresar a la versión anterior:** antes, termina o cancela los pedidos abiertos con cupón. La versión anterior no conoce el descuento y los cobraría completos.
- **Archivos:** `lib/discount-rules.ts`, `lib/online-store.ts`, `lib/online-order-price.ts`, `lib/welcome-coupon-activation.ts`, `app/api/tienda/cupon/route.ts`.
- **Pruebas:** `tests/unit/cupones-pedido.test.ts` y `e2e/cupones-tienda.spec.ts`.
