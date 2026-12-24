# Checklists del negocio

Listas de apertura, cierre y revisión semanal que el equipo va marcando. Se reinician solas: las diarias cada día y las semanales cada lunes, a la hora de la sucursal.

## Marcar: Checklists (menú del POS)

Cualquier empleado con sesión entra a **Checklists** desde el menú, debajo de Apartados.

- **Cada lista muestra:**
  - el periodo: "Hoy, jue 24 dic" o "Esta semana (desde el lun 21 dic)";
  - una barra de avance, por ejemplo "3 de 5";
  - sus puntos.
- **Al marcar un punto** queda **quién y a qué hora**. Si dos personas lo marcan a la vez, se queda la primera marca.
- **Desmarcar** quita la marca del periodo actual. No cambia el historial de periodos pasados.

## Editar e historial: Administración → Checklists

Está en `/configuracion/checklists` y pide la sesión de Administración.

- **Nueva lista:** se le pone nombre, se elige si se reinicia **todos los días** o **cada semana**, y se escriben los puntos uno por renglón (máximo 30).
- **Editar:**
  - un punto que se deja con el mismo texto conserva su historial;
  - uno que se quita deja de aparecer, pero su historial se guarda;
  - uno nuevo empieza sin marcar.
- **Apagar / Encender:** una lista apagada ya no aparece en Checklists ni en el Resumen.
- **Historial:** muestra los últimos 14 días (o las últimas 8 semanas) con cuánto se hizo (verde si se completó, ámbar si quedó a medias, rojo si no se tocó) y quién marcó.

## Resumen de Administración

Una tarjeta muestra el avance de hoy y de esta semana de cada lista activa, por ejemplo "Apertura ✓ completa · Cierre 2 de 5", con el botón **Ver checklists**.

## Listas iniciales

La migración `20270102100000_checklists` carga tres listas que se pueden editar o apagar:
- **Apertura** (diaria): caja con fondo, máquina y molino, ingredientes, limpieza y pedidos en línea.
- **Cierre** (diaria): corte, limpieza de la máquina, sobrantes, basura, apagar y cerrar.
- **Revisión semanal:** existencias bajas, caducidades, refrigeradores, buzón y opiniones.

## Técnico

- **Modelos:** `Checklist`, `ChecklistItem` (se desactiva, no se borra) y `ChecklistCheck` (único por punto y periodo; `periodKey` es el día o el lunes de la semana).
- **Reglas puras:** `lib/checklists-shared.ts` (periodos, etiquetas, avance, validación del editor y `planItemChanges`). Pruebas en `tests/unit/checklists.test.ts`.
- **Servidor:** `lib/checklists.ts` (lo de hoy, el Resumen y la pantalla de Administración con historial) y `actions/checklists.ts`.
  - Marcar requiere sesión de empleado.
  - Editar requiere sesión de Administración y el permiso `CONFIGURACION_SISTEMA_GESTIONAR`.
- **Páginas:** `app/checklists`, `app/configuracion/checklists`. Componentes en `components/checklists/`.
- **e2e:** `e2e/checklists.spec.ts`.
