# Registro de errores del sistema

**Administración → Errores** (`/administracion/errores`), solo para Administración.

Cuando algo falla en el sistema, queda anotado aquí para que el administrador lo vea sin tener que revisar la consola del servidor.

## Qué se registra

| Origen | Qué es |
|---|---|
| **Acción** | Una falla inesperada al guardar algo (cobrar, editar un producto…). Se anota la pantalla desde donde pasó. Los avisos normales ("No hay turno abierto", "Ya existe un cliente con ese teléfono") **no** son errores y no se anotan. |
| **Página** / **API** | Una pantalla o ruta que no se pudo mostrar. |
| **Tarea de fondo** | Lo automático: WhatsApp, Slack, cajón de dinero, cumpleaños, papelera, bitácora. |
| **Servidor** | Cualquier otra falla anotada por el servidor (pedidos de la tienda, registro, cuenta). |
| **Navegador** | Una pantalla que falló en la computadora o tablet de un empleado con sesión. Lo que pasa en el navegador de un visitante de la tienda no se anota, para que nadie pueda llenar el registro. |

Cada error se muestra con:
- su origen y desde dónde pasó;
- el mensaje y cuántas veces ha pasado;
- la primera y la última vez;
- el **Detalle técnico** (la pila de llamadas), para quien dé soporte.

Los errores iguales se juntan en uno solo y se cuentan, aunque cambien los números o los ids del mensaje.

## Qué se puede hacer

- **Resuelto:** saca el error de *Pendientes*. Si vuelve a pasar, regresa solo a *Pendientes*.
- **Marcar todos como resueltos.**
- **Borrar resueltos**, con confirmación.
- **Probar el registro:** provoca un error a propósito para confirmar que el registro funciona; conviene hacerlo después de actualizar el sistema en el café. Debe aparecer *"Prueba del registro de errores"*.
- **Filtros** por estado (Pendientes, Resueltos, Todos) y por origen.

En el **Resumen** de Administración sale un aviso cuando hay errores sin revisar de las últimas 24 horas.

Marcar como resuelto y borrar quedan en la **Bitácora** (categoría *Errores del sistema*).

## Privacidad

Antes de guardar un error se le quitan:
- contraseñas en direcciones de conexión;
- tokens y claves;
- correos;
- teléfonos y números largos.

El mensaje se recorta a 600 caracteres y el detalle técnico a 4,000.

Los errores se borran solos 90 días después de la última vez que pasaron.

## Pantalla de error

Si una pantalla falla, ahora sale *"Algo salió mal"* en español, con los botones **Intentar de nuevo** y **Volver al Punto de Venta**, o **Ir a la tienda** si se estaba en la tienda. Antes salía la pantalla de Next en inglés.

## Detalles técnicos

- **Base de datos:** tabla `system_errors`, con un renglón por `fingerprint`. Migración `20270106100000_registro_errores`.
- **Captura:** `instrumentation.ts` envuelve `console.error` (`installConsoleCapture`) y exporta `onRequestError`. Se espera 150 ms antes de guardar lo de la consola, para que un error que también llega por `onRequestError` (que trae la ruta) no se cuente dos veces.
- **`safeAction`:** los errores de programación (`TypeError`, `RangeError`…) y los de conexión con la base de datos ya no se le muestran tal cual al usuario: se anotan y se muestra un mensaje genérico. Antes, un `TypeError` le enseñaba su mensaje técnico al usuario.
- **Límites:** a lo más 60 errores guardados por minuto. Si la base de datos no responde, se deja de intentar durante un minuto. Lo que Prisma escribe con `prisma:` se ignora, porque el mismo error ya se anota por otro lado.
- **Apagar el registro:** `ERROR_LOG=off` en el `.env`.
- **Código:** `lib/error-log-shared.ts` (reglas puras), `lib/error-log.ts`, `actions/system-errors.ts`, `app/error.tsx` y `app/global-error.tsx`.
