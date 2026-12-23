# Gastos y utilidad neta

**Dónde:** Compras → Gastos (`/compras/gastos`). Solo el rol ADMINISTRADOR
con sesión de Administración.

## Qué va aquí y qué no

- **Sí:** renta, nómina y sueldos, luz/agua/gas/internet, mantenimiento,
  limpieza y operación, publicidad, comisiones de banco y terminal,
  impuestos y trámites.
- **No:** compras de mercancía o insumos (café, leche, collares…). Esas ya
  cuentan como costo de lo vendido en Reportes → Utilidad; si también se
  capturan como gasto, se restan dos veces.

## Cómo se captura

1. Descripción, categoría, monto, fecha y cómo se pagó (transferencia,
   tarjeta o efectivo).
2. **Negocio:** Cafetería, Pet Shop o los dos (compartido). Por ahora solo
   se guarda; la utilidad neta es del negocio completo.
3. **Gasto fijo de cada mes:** marca la renta, los sueldos, etc. Al empezar
   un mes, "Copiar gastos fijos de <mes anterior>" los repite con el mismo
   día (o el último día del mes si no existe). Se puede apretar varias
   veces: no duplica.
4. **Sale de la caja:** el gasto se paga con el efectivo del turno abierto.
   Se registra también como retiro del turno, para que el corte cuadre. Es
   siempre de hoy y en efectivo. Después no se puede cambiar el monto, la
   fecha ni la forma de pago, porque ya están en el corte.

En **Caja → Registrar retiro/ingreso**, un retiro se puede marcar como
**"Es un gasto del negocio"** (hielo, garrafón…) con su categoría. Queda en
Gastos con la etiqueta "de la caja". Un retiro sin marcar (guardar o
depositar dinero) no es gasto.

**Quitar** un gasto que salió de la caja deja el retiro en el corte: el
dinero sí salió, solo deja de contar como gasto.

## Utilidad neta (Reportes → Utilidad)

```
Utilidad neta = (ingresos sin IVA − costo de lo vendido) − gastos del periodo
```

- Usa las líneas con costo registrado. Los productos sin costo no entran
  (el reporte ya lo avisa).
- Las devoluciones ya están descontadas de los ingresos.
- Los atajos **Este mes** y **Mes pasado** dan meses completos. Con un
  rango que corta un mes a la mitad, la renta del día 1 cuenta completa o
  no cuenta.

## Técnico

- Modelo `Expense` (`expenses`), enum `ExpenseCategory`. Migración
  `20261222140000_gastos`.
- `date` es `@db.Date`: el día al que corresponde, sin hora ni zona.
- `copiedFromId` evita copiar dos veces el mismo gasto fijo al mismo mes.
- `cashMovementId` enlaza el retiro de caja.
- Acciones: `actions/expenses.ts`, y `actions/cash.ts`
  (`expenseCategory`). Cálculos puros en `lib/expense-shared.ts`
  (`tests/unit/gastos.test.ts`). Pruebas de pantalla: `e2e/gastos.spec.ts`.
