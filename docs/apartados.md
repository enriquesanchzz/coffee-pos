# Apartados

Un cliente deja productos de Pet Shop apartados con un anticipo, los va pagando en abonos y se los lleva cuando termina de pagar.

## Hacer un apartado (Punto de Venta)

1. Arma la cuenta como siempre y elige al cliente.
2. Toca **Apartar**. Solo aparece si hay productos de Pet Shop, y no en cuentas retomadas ni en pedidos en línea.
3. Elige la forma de pago y captura el **anticipo**, con el teclado o con 10%, 20% o 50%. El mínimo es el 10% del total, y el botón de 10% pone esa cantidad exacta.
4. Toca **Apartar con $…**. En la confirmación puedes imprimir el ticket o enviarlo por WhatsApp.

**Con cafetería en la misma cuenta** se aparta solo lo de Pet Shop. El café se queda en la cuenta: toca **Seguir con cafetería** para cobrarlo.

Si el anticipo cubre el total no se aparta: se cobra como venta normal.

**La fecha límite** sale del plazo de **Administración → Caja y turnos** (30 días por omisión, de 1 a 365). Cambiarlo no mueve los apartados que ya existen.

Las piezas quedan **apartadas**: ni la caja ni la tienda en línea las venden mientras el apartado siga activo. El precio queda fijo; si baja antes de entregarlo, se cobra el precio más bajo.

## Abonar, entregar o cancelar (menú Apartados)

- **Abonar:** captura el monto y la forma de pago. Hace falta un turno de caja abierto.
- **Liquidar y entregar:** abre el apartado en el Punto de Venta.
  - Al cobrar, **lo abonado se aplica solo** ("Abonos del apartado …").
  - En caja solo se cobra lo que falte.
  - La venta se registra completa ese día.
- **Cancelar** (pide permiso para anular ventas):
  - Las piezas vuelven a la venta.
  - Lo abonado queda como **saldo a favor** del cliente en un vale (VALE-…), que se cobra en caja como cualquier vale.
  - No se devuelve en efectivo desde aquí. Si se decide devolverlo, se hace como retiro de caja y se avisa al cliente que el vale ya no vale.

Los apartados vencidos se marcan en rojo, y arriba de la lista se dice cuántos hay. No se cancelan solos: llama al cliente o cancélalo.

## Dinero y cortes

- **Abono en efectivo:** entra a la caja del turno como un ingreso ("Abono del apartado APT-…"), así el corte cuadra.
- **Abono con tarjeta o transferencia:** cuenta en **Reportes → Conciliación** el día del abono.
- **Entrega:** la parte abonada aparece como pago con **vale** en la venta, porque el dinero ya se había recibido en los abonos.
- **Mientras el apartado está activo,** el vale de los abonos solo sirve para entregarlo. La caja lo rechaza en cualquier otra venta.
- **Si se anula la venta de entrega,** el apartado queda cancelado y lo abonado vuelve al vale como saldo a favor.

Cada apartado, abono y cancelación queda en la **Bitácora**.

## Código

- `lib/layaways.ts`: crear, abonar, cancelar y listar.
  - Un apartado es un `OnlineOrder` con `kind = APARTADO`.
  - Así reutiliza el apartado de piezas y el cobro de los pedidos en línea.
- `lib/layaways-shared.ts`: el anticipo mínimo, qué se puede apartar, el saldo y el vencimiento. Sus pruebas unitarias están en `tests/unit/apartados.test.ts`.
- `actions/layaways.ts`, `components/pos/layaway-panel.tsx`, `app/apartados/ticket`, `app/apartados`, `components/apartados/layaway-board.tsx`.
- Pruebas de navegador: `e2e/apartados.spec.ts`.
