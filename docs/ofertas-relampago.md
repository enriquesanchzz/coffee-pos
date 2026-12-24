# Ofertas relámpago

Sirve para:

- **Clientes:** ver un descuento claro, con precio tachado y cuánto tiempo le queda.
- **Negocio:** mover inventario o darle empuje a una fecha (fin de semana, Navidad) sin tocar el precio del producto.

Solo aplica en la **tienda en línea**. Las promociones del mostrador (2x1, día temático, paquetes) siguen en Promociones.

## Para Administración: Promociones → Ofertas relámpago

Se entra desde el botón **Ofertas relámpago (tienda)** en Promociones (`/promociones/relampago`).

- **Nueva oferta:**
  - nombre, que se ve en la tienda;
  - descuento, de 5% a 90%;
  - cuándo empieza y cuándo termina, máximo 14 días; si empieza antes de ahora, empieza ya;
  - **piezas en oferta por producto** (opcional): al pedirse esas piezas, el producto vuelve a su precio aunque la oferta siga;
  - los productos, solo los que están en la tienda en línea. La lista muestra el precio normal y el de oferta.
- **Precio de oferta:** el precio menos el %, redondeado a pesos enteros.
- **Un producto no puede estar en dos ofertas al mismo tiempo.** Si se encima, el aviso dice en cuál está.
- **Lista de ofertas:** estado (programada, en curso, terminada, cancelada) y resultado: pedidos, piezas, cuánto se vendió y cuánto descuento se dio. Solo cuentan pedidos no cancelados. Por producto dice cuántas se pidieron y si ya llegó al tope.
- **Cancelar oferta:** los productos regresan a su precio en ese momento. Los pedidos ya hechos conservan su precio de oferta.

Crear y cancelar quedan en la Bitácora como "Cambió una promoción o combo".

## En la tienda

- **Portada:** la fila **Ofertas relámpago**, arriba de las categorías, mientras no se busque ni se filtre. Si todas terminan a la misma hora, la cuenta regresiva va en el título.
- **Tarjetas:** etiqueta −%, precio normal tachado, precio de oferta y "Termina en 05:20:32". Con 10 piezas o menos en oferta, también "Quedan N en oferta".
- **Ficha del producto:**
  - franja con el nombre de la oferta, el %, la cuenta regresiva y las piezas que quedan;
  - en los datos para Google, el precio de oferta con `priceValidUntil`.
- **Carrito:** "Oferta relámpago −%" y el precio tachado.
- **Al terminar** la cuenta regresiva, la página se vuelve a cargar sola y el producto regresa a su precio.
- **Lector de pantalla:** lee "Termina en 5 horas y 20 minutos" sin anunciar cada segundo, y "Antes $549.00, ahora $384.00".

## El pedido y la caja

- **Al pedir:** el pedido toma la oferta vigente en ese momento. La línea guarda el precio de oferta, el precio normal (`listPrice`) y la oferta (`flashSaleId`).
- **Tope:** si el cliente pide más piezas de las que quedan en oferta, el pedido no pasa y el aviso dice cuántas quedan. Se revisa dentro de la misma transacción, así que dos pedidos al mismo tiempo no se pasan del tope.
- **Al cobrar en caja** se respeta el precio del pedido, como cualquier pedido de la tienda (`lib/online-order-price.ts`), aunque la oferta ya haya terminado.

## Técnico

- **Modelos:**
  - `FlashSale` (nombre, %, ventana, tope, cancelada) y `FlashSaleProduct`;
  - `OnlineOrderItem.flashSaleId` y `listPrice`.
- **Migración:** `20261226100000_ofertas_relampago`.
- **Reglas:** `lib/flash-sales-shared.ts` (precio de oferta, validación, estado, cuenta regresiva).
- **Tienda:** `lib/flash-offers.ts` (ofertas vigentes y piezas que quedan). Lo usa `lib/online-store.ts` en catálogo, ficha, carrito y pedido.
- **Administración:** `lib/flash-sales.ts`, `actions/flash-sales.ts`, `app/promociones/relampago/page.tsx` y `components/promociones/flash-sales-board.tsx`.
- **Cuenta regresiva:** `components/publico/flash-countdown.tsx`.
- **Pruebas:** `tests/unit/ofertas-relampago.test.ts` y `e2e/ofertas-relampago.spec.ts`.
