# Devoluciones y cambios en caja

Primera funcionalidad de la comparación contra otro sistema de tienda y POS
(22/12/2026). Antes, el POS solo podía **anular la venta completa** y solo
dentro del turno abierto. Los términos de la tienda ya prometían cambios
dentro de `storeReturnDays` días.

## Cómo se usa

1. **Caja → Devolución o cambio**, o **Ventas → detalle → Devolución o
   cambio**. Se busca la venta por el **folio del ticket**, que son los
   últimos 8 caracteres.
2. Se eligen las piezas que regresan. Lo de reventa vuelve al inventario por
   omisión. Lo preparado (bebidas, alimentos) se da de baja como **merma**.
   Cada renglón se puede cambiar.
3. Se elige cómo se regresa el dinero:
   - **Vale para cambio** (la opción por omisión): se emite un vale
     `VALE-XXXXXX` con el saldo. En el POS, al cobrar, se pulsa
     "¿Paga con un vale de saldo a favor?" y se escribe el código. El vale se
     gasta por partes. Si la venta que lo usó se anula, el saldo regresa.
   - **Efectivo**: sale de la caja del turno abierto como retiro ligado a la
     devolución.
   - **Tarjeta / Transferencia**: solo se registra. La devolución se hace en
     la terminal o en el banco.
4. Se capturan el motivo y el **PIN de alguien con el permiso
   `DEVOLUCION_REALIZAR`** (gerente o administrador por omisión).

## Reglas

- Solo ventas cobradas, dentro de los días de cambio de Configuración → Sitio
  público. Con 0 días se aceptan solo durante las primeras 24 horas.
- Se necesita un turno abierto, porque el reembolso sale de él.
- El **envío** y la **ropa de segunda mano** no se devuelven, conforme a los
  términos.
- Lo que se regresa es lo que se pagó por esas piezas, con el descuento de la
  venta repartido en proporción. La propina no se regresa. Cuando la
  devolución completa la venta, se regresa exactamente lo que faltaba. El
  cálculo está en `lib/return-math.ts` y lo usan la pantalla y el servidor.
- Cuando ya no queda nada de la venta, se le quitan sus puntos de lealtad y
  su cupón personal vuelve a quedar libre, igual que al anular.
- Una venta con devoluciones **ya no se puede anular**: se completaría la
  devolución de lo que falta.

## Dónde se ve

- **Corte de caja** (pantalla y comprobante impreso): la sección
  "Devoluciones" muestra el desglose por método. El efectivo esperado resta
  los reembolsos en efectivo, separados de los retiros normales. "Cobrado por
  tipo" incluye los pagos con vale.
- **Ventas**: la métrica "Devoluciones" muestra el neto, y el detalle de la
  venta muestra el historial de sus devoluciones.
- **Reportes** (estadísticas y utilidad): las devoluciones restan **en la
  fecha de la venta original**. Una venta devuelta completa ya no cuenta como
  ticket. Por eso un reporte de un mes ya cerrado puede cambiar si después
  hubo una devolución.

## Modelo de datos

- `SaleReturn`: la devolución, con su turno, quién la hizo, quién la
  autorizó, el motivo, el método y el monto.
- `SaleReturnItem`: las piezas devueltas, su monto y si regresaron al
  inventario.
- `Voucher`: el vale, con `amount` y `balance`.
- `SalePayment.voucherId`: liga cada pago con vale a su vale.
- `CashMovement.saleReturnId`: liga el reembolso en efectivo a su devolución.
- `PaymentMethod.VALE`: no se puede activar en Configuración ni en la tienda
  en línea.

Los movimientos de inventario de una devolución tienen la nota
`Devolución venta <id>` y tipo VENTA con cantidad positiva. Si la pieza se da
de baja, se registra además un movimiento MERMA negativo.

## Pruebas

- `tests/unit/devoluciones.test.ts`: el cálculo del reembolso y la vista neta
  de los reportes.
- `e2e/devoluciones.spec.ts`: el reembolso en efectivo, un cambio con vale y
  merma, el cobro con vale en el POS, la anulación que regresa el saldo y el
  historial en Ventas.
