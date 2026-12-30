# Conciliación de pagos

Se abre en **Reportes → Conciliación**. Sirve para comprobar que lo cobrado con **tarjeta** y **transferencia** de verdad llegó a tu cuenta, y para detectar comprobantes falsos.

El efectivo no se concilia aquí: se cuadra en el corte de caja.

Quién la puede usar: solo administradores con el permiso de ver Utilidad.

## Tarjeta (y transferencias por día)

Para cada día con cobros, el sistema calcula lo **esperado**:

- suma los pagos con ese método de las ventas completadas;
- no cuenta las ventas anuladas;
- resta las devoluciones reembolsadas por ese mismo medio;
- incluye la propina, igual que el cargo en la terminal;
- en tarjeta, suma los pagos en línea con Clip el día en que se pagaron y resta sus reembolsos ([`pago-en-linea.md`](pago-en-linea.md)).

Para conciliar un día:

1. Pulsa **Conciliar** en el día.
2. Escribe lo que depositó la terminal o lo que llegó al banco, y la **comisión** que cobraron.
3. El sistema muestra al momento si cuadra o la diferencia. La diferencia se calcula como recibido + comisión − esperado.
4. Si hay diferencia, escribe en la nota a qué se debe. Por ejemplo: "el banco depositó el sábado junto con el viernes" o "falta un voucher".

Estados de un día:

| Estado | Significa |
|---|---|
| Pendiente | Todavía no se concilia. |
| Cuadra | Recibido + comisión = esperado. |
| Con diferencia | Falta o sobra dinero; se guardó con una nota. |
| Cambió, revisar | Se concilió, pero después cambió lo esperado (una anulación o una devolución). Vuelve a revisarlo. |

Arriba de la lista ves el resumen del mes: lo cobrado, lo recibido, las comisiones, su porcentaje sobre lo conciliado y la suma de las diferencias. Compara ese porcentaje con lo que dice tu contrato de la terminal.

Para regresar un día a pendiente: **Corregir → Quitar conciliación**.

## Transferencias por confirmar

En la pestaña **Transferencia** está la lista de transferencias del mes que nadie ha confirmado. Cada una muestra monto, venta, cliente y la referencia que se anotó al cobrar.

Búscala en tu banca en línea y pulsa **Confirmada en el banco**. Una captura de pantalla puede estar editada; el movimiento en tu banco no.

Si te equivocaste, activa "Mostrar también las ya confirmadas" y pulsa **Quitar confirmación**.

## Bitácora

Todo queda en Administración → Bitácora, en la categoría **Conciliación de pagos**: conciliar o corregir un día (con lo esperado, lo recibido, la comisión y la nota), quitar una conciliación, y confirmar o desconfirmar una transferencia.

## Detalles

- **Fecha de un cobro:** cuenta el día de la venta, en la zona horaria de la sucursal. Una cuenta de mesa que se abrió un día y se cobró al siguiente cuenta en el día en que se abrió.
- **Pedidos de la tienda en línea:** sus pagos con tarjeta o transferencia también entran, porque se registran como ventas.
- **Lo esperado se guarda como foto:** al conciliar se guarda lo esperado en ese momento. Si después cambia, el día pasa a "Cambió, revisar" y la diferencia mostrada ya es contra lo esperado actual.
- **Código:**
  - `lib/reconciliation-shared.ts`: cálculos puros, con pruebas en `tests/unit/conciliacion.test.ts`.
  - `lib/reconciliation.ts`: consultas.
  - `actions/reconciliation.ts`: acciones.
  - Tablas y columnas: `payment_reconciliations`, y `verifiedAt`/`verifiedById` en `sale_payments`.
