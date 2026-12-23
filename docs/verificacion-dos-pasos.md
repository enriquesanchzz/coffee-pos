# Verificación en dos pasos y sesiones de Administración

Protege la entrada a Administración. Además del email y la contraseña, se pide un código de 6 números de una app en el teléfono del administrador. Sirven Google Authenticator, Microsoft Authenticator, 1Password, Authy u otra app parecida. Si alguien averigua la contraseña, sin el teléfono no entra.

El POS (PIN o tarjeta) no cambia.

## Activarla (cada administrador)

1. Administración → **Mi cuenta** → **Activar verificación en dos pasos**.
2. Escanea el código QR con la app, o escribe la clave a mano.
3. Escribe el código que muestra la app → **Confirmar y activar**.
4. Aparecen **8 códigos de respaldo**. Guárdalos impresos o en un gestor de contraseñas. Cada uno sirve una sola vez para entrar sin el teléfono, y no se vuelven a mostrar.

Desde entonces, al entrar a Administración se pide primero la contraseña y luego el código.

Si el código "no coincide", revisa que la hora del teléfono esté en automático. El sistema acepta hasta 30 segundos de diferencia.

## Exigirla a todos

En Configuración → Seguridad, activa **Exigir verificación en dos pasos a los administradores**.

- Antes de encenderla tienes que activar la tuya; si no, el sistema no la guarda. Así no te quedas fuera.
- Un administrador que todavía no la tenga puede entrar con su contraseña, pero solo a Mi cuenta, hasta que la active.
- Mientras esté exigida, nadie puede desactivar la suya.

## Perdí el teléfono

- **Si todavía tienes los códigos de respaldo:** úsalos en lugar del código de la app. En Mi cuenta → **Generar códigos de respaldo nuevos** obtienes otros. Para desactivar y volver a activar con el teléfono nuevo, se pide un código vigente.
- **Si no tienes ninguno:** otro administrador abre Empleados → tu ficha → **Quitar verificación en dos pasos**. Eso también cierra tus sesiones. Entras solo con la contraseña y la vuelves a activar.

Si solo hay un administrador y pierde el teléfono y los códigos, se puede quitar directamente en la base de datos:

```sql
UPDATE employees SET "totpSecret" = NULL, "totpPendingSecret" = NULL, "totpEnabledAt" = NULL, "totpLastStep" = NULL WHERE email = '...';
DELETE FROM recovery_codes WHERE "employeeId" = (SELECT id FROM employees WHERE email = '...');
```

## Sesiones abiertas

Mi cuenta muestra en qué equipos está abierta tu sesión de Administración: navegador, sistema, IP, cuándo entró y su última actividad. Puedes cerrar una sesión o **todas las demás**. El equipo que queda fuera tiene que volver a entrar.

Las sesiones también se cierran solas:

- al **desactivar** al empleado;
- al **cambiarle la contraseña**. Si cambias la tuya, se cierran tus otras sesiones y la actual sigue abierta;
- cuando otro administrador usa **Cerrar sus sesiones** en Empleados;
- al pulsar **Salir / Cambiar de empleado**, o cuando alguien teclea un PIN en ese navegador.

## Detalles técnicos

- **TOTP (RFC 6238):** SHA-1, 6 dígitos, pasos de 30 s, tolerancia de ±1 paso. Está implementado en `lib/totp.ts`, sin dependencias, y se prueba con los vectores del RFC.
- **Un código no se puede usar dos veces:** `Employee.totpLastStep` guarda el último paso aceptado.
- **Clave cifrada:** la clave se guarda con AES-256-GCM, usando una llave derivada de `SESSION_SECRET` (`lib/secret-box.ts`).
  - Un respaldo de la base por sí solo no permite generar códigos.
  - Si cambias `SESSION_SECRET`, las claves guardadas dejan de servir y cada administrador tiene que volver a activar la suya. Otro administrador se la quita antes, o se usa el SQL de arriba.
- **Códigos de respaldo:** se guardan solo como hash (scrypt, igual que las contraseñas) en `recovery_codes`.
- **Sesiones:** viven en `admin_sessions`. La cookie guarda el id de la sesión y cada petición verifica que siga abierta y vigente. La última actividad se actualiza cada 5 minutos como máximo.
- **Intentos fallidos:** los códigos equivocados usan el mismo límite de intentos que la contraseña (Configuración → Seguridad).
- **Bitácora:** queda registro de activar, desactivar o quitar la verificación, de códigos incorrectos y de cierres de sesión, en la categoría **Sesión**.

## Al instalar esta versión

- Ejecuta `npx prisma migrate deploy`, que agrega las columnas a `employees` y `branches` y las tablas `recovery_codes` y `admin_sessions`.
- Las sesiones de Administración abiertas antes de actualizar se cierran y hay que volver a entrar con la contraseña. El POS por PIN no se ve afectado, salvo que ese navegador tuviera abierta Administración.
