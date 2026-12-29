# Cajón de dinero

El cajón de dinero se conecta a la impresora de tickets con su cable (RJ11/RJ12, el que parece de teléfono). Para abrirlo, el sistema le manda a la impresora la señal estándar ESC/POS (`ESC p`), y ella abre el cajón.

> **En producción (Windows) usa "Impresora en red (IP)".** El modo USB no
> funciona en Windows: depende del comando `lp`, que solo existe en Mac y
> Linux. Si se elige, "Probar" responde "Esta computadora no tiene el comando
> de impresión (lp)". El modo de red no depende del sistema y sí funciona.

## Configurarlo

En **Administración → Configuración → Caja y turnos → Cajón de dinero**:

| Conexión | Cuándo | Qué escribir |
|---|---|---|
| **Impresora en red (IP)** | La impresora tiene cable de red o WiFi. | La IP de la impresora y el puerto (casi siempre `9100`). La IP sale en la hoja de prueba: con la impresora apagada, se deja apretado FEED y se prende. |
| **Impresora USB en esta computadora** (no funciona en Windows) | La impresora está conectada por USB a la computadora donde corre el sistema, y esa computadora es Mac o Linux. | El nombre de la impresora en esa computadora. En Mac: Terminal → `lpstat -p` (p. ej. `EPSON_TM_T20III`). |
| **Sin cajón conectado** | No hay cajón, o se abre con llave. | — |

- **Conector del cajón:** casi todos usan el **pin 2**. Si "Probar" manda la señal y el cajón no abre, se cambia al pin 5.
- **Abrir solo con efectivo:** encendido, el cajón se abre al cobrar o devolver en efectivo, al recibir un abono en efectivo de un apartado y al registrar un retiro o ingreso de caja. Con tarjeta, transferencia o vale no se abre.
- **Probar: abrir el cajón:** manda la señal en ese momento. Si falla, se ve por qué; el último error se queda en la tarjeta hasta que vuelva a abrir bien.

Solo se aceptan IPs de la red del negocio (192.168…, 10…, 172.16–31…). El sistema no se conecta a direcciones de internet.

## Abrir sin venta

En **Caja**, el botón **Abrir cajón** (aparece cuando hay un cajón configurado) pide un motivo, por ejemplo "dar cambio". Queda en **Administración → Bitácora** con el nombre de quien lo abrió, el motivo y la hora (acción "Abrió el cajón sin venta"). Si la impresora no responde, también queda el intento con el error.

## Si no abre

- **"rechazó la conexión" / "no respondió":** la IP o el puerto están mal, o la impresora está apagada o en otra red. Hay que revisar la hoja de prueba.
- **"Esta computadora no tiene el comando de impresión (lp)":** está elegido el modo USB en Windows. Hay que conectar la impresora por red y usar "Impresora en red (IP)".
- **"The printer or class does not exist":** el nombre de la impresora USB no coincide con `lpstat -p`.
- **Sale el mensaje de éxito pero no abre:** hay que cambiar de pin, y revisar que el cable esté en el puerto "DK" o "Drawer" de la impresora, no en uno de red.
- **El cobro nunca se detiene por el cajón:** si la señal falla al cobrar, la venta queda registrada igual y el error se ve en Configuración.

## Detalles técnicos

- Pulso: `1B 70 m 19 FA` (m = 0 pin 2, 1 pin 5): 50 ms encendido y 500 ms apagado.
- Red: conexión TCP directa a `IP:puerto`, con un límite de 4 s.
- USB: `lp -d <impresora> -o raw` en la computadora del servidor (CUPS en Mac y Linux; no existe en Windows).
- La apertura automática corre después de responder (`after()`), así que no hace esperar al cajero.
- Código: `lib/cash-drawer-shared.ts` (reglas), `lib/cash-drawer-transport.ts` (envío), `lib/cash-drawer.ts` y `actions/cash-drawer.ts`.
- Tabla `cash_drawer_config` (migración `20270103100000_cajon`).
