# Horas pico y cajeros

**Reportes → Horas pico** (`/reportes/horas`) muestra cuándo se vende más y cómo rinde cada cajero, para acomodar turnos donde hay más gente. Pide el mismo permiso que Estadísticas.

## Periodo

4, 8 o 13 semanas, contando hoy. Siempre son semanas completas, así cada día de la semana cuenta las mismas veces. Solo cuentan las ventas cobradas; las canceladas no.

## Lo que muestra

- **Resumen:**
  - ventas por semana;
  - el día más fuerte;
  - la hora más fuerte;
  - cuántas horas hay que reforzar.
- **Mapa de calor:**
  - Las filas son los días (lunes a domingo) y las columnas, las horas en que hubo ventas.
  - Cada cuadro trae las **ventas promedio por semana** y un color de 4 niveles: más oscuro, más ventas.
  - Al pasar el cursor o el dedo sobre un cuadro se ve el importe y cuántos cajeros cobraron en promedio.
- **Horas más fuertes:** las 5 franjas de día y hora con más ventas.
- **Para reforzar:** horas fuertes (los 2 niveles más altos) en las que, en promedio, cobró una sola persona.
- **Por cajero:**
  - ventas, importe y ticket promedio;
  - **horas con ventas** (horas distintas en que cobró al menos una venta) y **ventas por hora**;
  - qué parte de sus ventas cayó en las horas pico;
  - sus 3 horas más fuertes.

## Notas

- La hora es la de la sucursal (Configuración → zona horaria).
- El importe es el total cobrado, sin restar devoluciones. Para el neto con devoluciones está Estadísticas.
- "Cajero" es quien registró la venta (`Sale.employeeId`), aunque el turno sea de otra persona.

## Técnico

- **Reglas puras:** `lib/peak-hours-shared.ts` (`analyzePeakHours`: mapa, horas pico, reforzar, por día y por cajero). Pruebas en `tests/unit/horas-pico.test.ts`.
- **Lectura:** `lib/peak-hours.ts`.
- **Página:** `app/reportes/horas/page.tsx`. Entrada "Horas pico" en `REPORTES_SECTIONS`.
- **e2e:** `e2e/horas-pico.spec.ts`. Usa ventas a las 5:00, hora en que las demás pruebas no venden.
