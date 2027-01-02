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
- **"Cliente específico"** pide elegir al cliente al crear o editar el código (Descuentos). Los creados antes sin cliente dicen "Falta elegir de qué cliente es".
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

## Puntos

- Con su cuenta abierta, el cliente enciende "Usa tus puntos" en el carrito o al pedir. Se usan los más que permitan los topes de Clientes → Lealtad.
- Es puntos **o** cupón. Aplicar un cupón apaga los puntos, y al revés.
- Al pedir quedan apartados. Si se cancela o vence el pago en línea, regresan solos.
- En caja vale lo que aceptó, aunque los topes hayan cambiado. Si quitas piezas, se usan menos puntos y el resto regresa.

## Cupón de bienvenida

- Quien se da de alta en caja lo recibe **activo**. Quien se registra en línea (o hace su primer pedido) lo recibe **inactivo**: se activa cuando alguien **confirma su teléfono**.
- Al registrarse alguien en línea, el POS avisa en menos de 30 segundos y la barra de abajo muestra "N clientes por confirmar". Ahí está "Escribirle por WhatsApp" y "Confirmar teléfono". También se puede confirmar al elegir al cliente en la cuenta.
- La barra avisa de los registros de los últimos 30 días; los más viejos se confirman al elegir al cliente.
- Los días de vigencia corren desde que se activa.
- Al confirmar le llega su tarjeta por WhatsApp, sola si aceptó recibirlos y WhatsApp está conectado. Si no, queda el botón "Enviar tarjeta por WhatsApp". Un cupón en pesos usa la plantilla `tarjeta_lealtad`; uno en porcentaje, `tarjeta_bienvenida`.
- Los cupones que ya estaban activos no cambian.

## Técnico

- **Base de datos:** migración `20270119100000_cupon_pedido_en_linea`. Solo agrega: `online_orders.discountCodeId` y `discountTotal`; `discount_codes.awaitsFirstSale` y `activatedBySaleId`.
- **A mano en Windows:** agregar `api/tienda/cupon` al `path` de `C:\PataDePerro\tunel\config.yml` y reiniciar la tarea `PataDePerro-Tunel`. Sin esto, los descuentos no se calculan desde internet; lo demás funciona.
  - Señal: el cliente ve "Por ahora no podemos calcular descuentos en línea" (antes decía "No hay conexión y no pudimos calcular tu descuento").
  - Para revisarlo: `curl -i -X POST -H "content-type: application/json" -d "{}" https://patadeperro.club/api/tienda/cupon`. Un 404 vacío, sin `content-type`, es del túnel: falta la ruta. La tienda siempre contesta JSON.
- **Regresar a la versión anterior:** antes, termina o cancela los pedidos abiertos con cupón. La versión anterior no conoce el descuento y los cobraría completos.
- **Archivos:** `lib/discount-rules.ts`, `lib/online-store.ts`, `lib/online-order-price.ts`, `lib/welcome-coupon-activation.ts`, `app/api/tienda/cupon/route.ts`.
- **Pruebas:** `tests/unit/cupones-pedido.test.ts` y `e2e/cupones-tienda.spec.ts`.
