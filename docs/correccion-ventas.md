# Corregir una venta cobrada

Para los errores al cobrar que no son devoluciones: se marcó la forma de pago equivocada o la venta quedó con el cliente que no era. Antes la única salida era anular la venta y volver a cobrarla. Ahora se corrige en **Ventas → detalle de la venta → Corregir la venta**.

Lo usa Administración. Pide el permiso de anular ventas (VENTA_CANCELAR). Cada corrección pide un **motivo** y queda en el historial de la venta y en la Bitácora ("Corrigió una venta cobrada"), con el antes y el después.

## Forma de pago

- Se cambia el método de cada pago entre efectivo, tarjeta y transferencia. **El monto no cambia.**
- **Solo con el turno de la venta abierto.** El corte calcula el efectivo esperado y las propinas por forma de pago al cerrar el turno. Con el turno cerrado, el botón aparece desactivado y explica por qué.
- No se tocan los pagos con **vale**, porque se cobran con su código, ni las **transferencias ya confirmadas** en Conciliación. Para cambiar una de esas, primero se quita la confirmación.
- Si un pago deja de ser transferencia, se borra su referencia.

## Cliente

- Sirve para asignar el cliente que faltó, cambiarlo por el correcto o dejar la venta sin cliente.
- **Los puntos de la compra se mueven:** al cliente anterior se le quitan, igual que al anular una venta, incluidos los niveles y premios que dejan de alcanzarse si no se usaron. El nuevo los recibe con sus niveles y premios, como si hubiera comprado.
- **No se permite:**
  - si la venta tiene devoluciones;
  - si viene de un pedido en línea, porque el cliente es el que hizo el pedido;
  - si usó un cupón o descuento del cliente, porque ese beneficio era suyo;
  - regresar la venta a un cliente que ya la tuvo y perdió sus puntos.
- Se puede corregir aunque el turno ya esté cerrado: el cliente no afecta el corte.

## Lo que no cubre

- **Productos o cantidades:** se usa **Devolución o cambio**.
- **Venta completa equivocada:** se usa **Anular venta**, solo con el turno abierto.
- **Montos de un pago dividido** (por ejemplo, $100 en efectivo y $100 con tarjeta en lugar de $200 en efectivo): queda pendiente.

## Técnico

- **Modelo:** `SaleCorrection` (tipo PAGO o CLIENTE, resumen, antes y después en JSON, motivo, quién y cuándo). Migración `20261229100000_correccion_ventas`.
- **Reglas puras:** `lib/sale-corrections-shared.ts`. Sus pruebas están en `tests/unit/correccion-ventas.test.ts`.
- **Lectura:** `lib/sale-corrections.ts`.
- **Acciones:** `correctSalePayments` y `correctSaleCustomer`, en `actions/sale-corrections.ts`.
  - Bloquean la venta y luego los clientes, en el mismo orden que cobrar, anular y devolver.
- **Lealtad:** se usan `revertSalePoints` y `awardSalePoints`.
  - `awardSalePoints` revisa ahora por venta **y cliente** que no se hayan dado ya los puntos.
  - Para una venta normal es lo mismo; con el cambio, el cliente nuevo puede recibir los puntos que se le quitaron al anterior.
- **e2e:** `e2e/correccion-ventas.spec.ts`.
