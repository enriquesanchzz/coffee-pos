# Calendario de temporadas

Las fechas fuertes del año (Navidad, Día del Perro, San Valentín…) en un solo lugar, con aviso anticipado y lo que pasó el año pasado. Sirve para surtir y preparar promociones a tiempo.

## Dónde

- **Promociones → Temporadas** (`/promociones/temporadas`). Lo usa Administración con el permiso de gestionar promociones.
- **Resumen de Administración:** cuando una temporada está **en curso** o empieza dentro de su aviso, sale una tarjeta con su nombre y "Empieza en N días" o "En curso · quedan N días", y un botón **Preparar temporada**.

## Cada temporada

- **Se repite cada año:** nombre, día y mes de inicio y de fin.
  - Si termina antes de empezar (ej. 26 dic – 6 ene), cruza el año.
  - Dura hasta 3 meses.
  - No se acepta el 29 de febrero.
- **Avisar días antes:** de 0 a 90. Por omisión, 21.
- **Qué preparar:** una nota libre.
- **Desactivar, activar o borrar:** desactivada no avisa.

En la tarjeta de cada temporada:

- **El año pasado:** cuánto se vendió y en cuántas ventas en las mismas fechas.
- **Este año** (si está en curso): lo que va contra los mismos días del año pasado, en %.
- **Lo más vendido el año pasado** (si está en curso o próxima): los 8 productos con más piezas vendidas, y cuántas hay hoy de los que llevan inventario.
  - Resalta los que tienen menos piezas de las que se vendieron y sugiere revisar Compras.

## Temporadas que ya vienen

La migración carga las fechas de México. Se pueden editar o borrar:

| Temporada | Fechas |
| --- | --- |
| Día de Reyes | 2–6 ene |
| San Valentín | 7–14 feb |
| Día del Niño | 25–30 abr |
| Día de las Madres | 4–10 may |
| Día Internacional del Perro | 20–26 ago |
| Fiestas patrias | 10–16 sep |
| Halloween y Día de Muertos | 20 oct – 2 nov |
| El Buen Fin | 13–17 nov |
| Navidad y Año Nuevo | 1–31 dic |

El Buen Fin cambia de fecha cada año: hay que ajustarlo.

## Técnico

- **Modelo:** `Season`. Migración `20261231100000_temporadas`, con las temporadas iniciales.
- **Reglas puras:** `lib/seasons-shared.ts` (fechas de cada año, estado, frases y validación). Pruebas en `tests/unit/temporadas.test.ts`.
- **Lectura:** `lib/seasons.ts`.
  - `listSeasons` da las ventas del año pasado, lo que va del año y los productos más vendidos con su existencia.
  - `upcomingSeasons` alimenta el Resumen.
- **Acciones:** `actions/seasons.ts`.
- **Pantalla:** `components/promociones/seasons-board.tsx`.
- **e2e:** `e2e/temporadas.spec.ts`.
