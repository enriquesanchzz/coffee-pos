# Mover el servidor de la Mac a una PC con Windows

Guía para que una PC de escritorio con Windows sea el servidor del POS en
lugar de la Mac. El código es el mismo; cambia lo que vive fuera del repo:
cómo arranca el servidor, el túnel de Cloudflare y el respaldo.

| En la Mac | En Windows |
|---|---|
| pm2 (`pm2 restart coffee-pos`) | Servicio de Windows con NSSM (`nssm restart coffee-pos`) |
| `cloudflared` de Homebrew como servicio | `cloudflared` para Windows como servicio |
| `~/.coffee-pos-scripts/backup-db.sh` + launchd + iCloud | `scripts\windows\respaldo.ps1` + Programador de tareas + OneDrive/disco |
| Fotos en `~/.coffee-pos-data/uploads` | `%USERPROFILE%\.coffee-pos-data\uploads` (o `UPLOAD_DIR`) |

> **Regla del cambio:** nunca dejes las dos máquinas sirviendo a la vez. Si la
> Mac sigue encendida con pm2 o con el túnel, unas ventas caen en una base y
> otras en la otra, y Cloudflare reparte las visitas entre las dos.

## 1. Preparar la PC

1. **Energía:** Configuración → Sistema → Energía: suspender **Nunca**. En el
   BIOS, si existe, "Restore on AC power loss" → **Power On** (vuelve sola
   tras un apagón).
2. **Windows Update:** fija las *horas activas* en el horario del café para
   que no reinicie mientras se vende.
3. **IP fija:** en el router, una *reserva DHCP* para la PC. Las tablets
   entrarán por `http://<IP-de-la-PC>:3000`.
4. **Red privada:** Configuración → Red → la red del café como **Privada**.
5. **Firewall:** abre el 3000 solo en redes privadas (PowerShell como
   administrador). El 3001 **no** se abre: solo lo usa el túnel dentro de la
   misma PC.

   ```powershell
   New-NetFirewallRule -DisplayName "Coffee POS 3000" -Direction Inbound -Protocol TCP -LocalPort 3000 -Profile Private -Action Allow
   ```

6. Instala:
   - **Node.js 20 LTS o más nuevo** (nodejs.org, instalador `.msi`).
   - **Git for Windows**.
   - **PostgreSQL** con la **misma versión mayor** que la Mac (en la Mac:
     `psql --version`). Durante la instalación anota la contraseña del
     usuario `postgres`. Agrega `C:\Program Files\PostgreSQL\<versión>\bin`
     al PATH para tener `psql`, `pg_dump` y `pg_restore` en la terminal.
   - **NSSM** (nssm.cc) — descomprime `nssm.exe` (carpeta `win64`) en
     `C:\nssm\` y agrégala al PATH.
   - **cloudflared** para Windows (instalador `.msi` de Cloudflare).

## 2. Código y configuración

Carpeta sugerida: `C:\coffee-pos` (rutas cortas, sin espacios).

```powershell
git clone https://github.com/enriquesanchzz/coffee-pos.git C:\coffee-pos
cd C:\coffee-pos
```

Copia el `.env` de la Mac a `C:\coffee-pos\.env` y revisa:

- `DATABASE_URL` → la base nueva, p. ej.
  `postgresql://postgres:<contraseña>@localhost:5432/nomada_pos`.
- `SESSION_SECRET` igual que en la Mac (así no se cierran sesiones; si lo
  cambias, todos vuelven a entrar con PIN y no pasa nada más).
- `PUBLIC_PORT=3001` y `NEXT_PUBLIC_SITE_URL=https://patadeperro.club`.
- Opcional: `UPLOAD_DIR=C:\coffee-pos-data\uploads` si no quieres las fotos
  dentro de tu carpeta de usuario.

Copia las fotos de la Mac (`~/.coffee-pos-data/uploads`, todo su contenido)
a `%USERPROFILE%\.coffee-pos-data\uploads` (o a tu `UPLOAD_DIR`). Una USB
o una carpeta compartida sirven.

Instala y compila (todavía sin la base, eso viene en el paso 4):

```powershell
npm ci
npx prisma generate
npm run build
```

## 3. Servicio de Windows (arranca solo al prender la PC)

En PowerShell **como administrador**:

```powershell
nssm install coffee-pos "C:\Program Files\nodejs\node.exe" server.js
nssm set coffee-pos AppDirectory C:\coffee-pos
nssm set coffee-pos AppStdout C:\coffee-pos-logs\servidor.log
nssm set coffee-pos AppStderr C:\coffee-pos-logs\servidor.log
nssm set coffee-pos AppRotateFiles 1
nssm set coffee-pos AppRotateBytes 10485760
nssm set coffee-pos Start SERVICE_AUTO_START
mkdir C:\coffee-pos-logs
```

- `AppDirectory` debe ser la carpeta del repo: Next lee el `.env` de ahí.
- El servicio corre como *LocalSystem*. Si dejas las fotos en la carpeta por
  defecto (`%USERPROFILE%`), ese usuario no la encuentra: **pon
  `UPLOAD_DIR` en el `.env`** con una ruta absoluta (p. ej.
  `C:\coffee-pos-data\uploads`), o haz que el servicio corra con tu usuario
  (`nssm edit coffee-pos` → pestaña *Log on*).
- Comandos: `nssm start coffee-pos`, `nssm stop coffee-pos`,
  `nssm restart coffee-pos`, `nssm status coffee-pos`.

Todavía **no** lo arranques; primero la base (paso 4).

> ¿Por qué no pm2? Funciona en Windows, pero `pm2 startup` no; hace falta
> otro paquete para que arranque con la PC y suele fallar tras actualizar
> Windows. NSSM lo deja como servicio normal.

## 4. El día del cambio (café cerrado)

**En la Mac:**

```bash
~/.coffee-pos-scripts/backup-db.sh        # respaldo de siempre, por si acaso
pm2 stop coffee-pos                       # nadie más vende en la Mac
brew services stop cloudflared            # el dominio deja de apuntar a la Mac
pg_dump -Fc --no-owner -d nomada_pos -f ~/Desktop/nomada_pos.dump
```

Si la base de la Mac no se llama `nomada_pos` o tiene usuario/contraseña,
usa el `DATABASE_URL` de su `.env` sin el `?schema=public`:
`pg_dump -Fc --no-owner -d "postgresql://…/nomada_pos" -f …`.

Pasa `nomada_pos.dump` a la PC.

**En la PC:**

```powershell
createdb -U postgres nomada_pos
pg_restore -U postgres -d nomada_pos --no-owner nomada_pos.dump
cd C:\coffee-pos
npx prisma migrate deploy      # debe decir que no hay migraciones pendientes
nssm start coffee-pos
```

Prueba desde una tablet con `http://<IP-de-la-PC>:3000`:

- Entrar con PIN, ver productos con foto, cobrar una venta de prueba y
  anularla.
- Abrir una cuenta de cliente con foto de mascota.
- Revisar `C:\coffee-pos-logs\servidor.log` si algo falla.

Después cambia el acceso directo/marcador de cada tablet y celular a la IP
nueva.

## 5. Túnel de Cloudflare (patadeperro.club)

Es el mismo túnel; solo se mueve de máquina. Desde la Mac copia:

- `~/.cloudflared/config.yml`
- el archivo de credenciales `<id-del-túnel>.json` que nombra su
  `credentials-file`.

El servicio de Windows corre como *LocalSystem* y lee su configuración de
`C:\Windows\System32\config\systemprofile\.cloudflared\`. Copia ahí los dos
archivos y en `config.yml` cambia la ruta:

```yaml
credentials-file: C:\Windows\System32\config\systemprofile\.cloudflared\<id-del-túnel>.json
```

Las reglas `ingress` no cambian: siguen mandando a `http://127.0.0.1:3001`.
Luego, como administrador:

```powershell
cloudflared service install
Start-Service cloudflared
```

Prueba desde el celular con datos (fuera de la WiFi):
`https://patadeperro.club/tienda`, `/registro` y una tarjeta `/lealtad/…`.
También que `https://patadeperro.club/pos` dé **404** (la puerta pública
sigue cerrando lo interno).

Alternativa: en el panel de Cloudflare (Zero Trust → Networks → Tunnels)
puedes migrar el túnel a "administrado desde el panel" e instalarlo en
Windows con `cloudflared service install <token>`; así no se copian
archivos, pero las rutas públicas se configuran en el panel en lugar de
`config.yml`.

Cuando todo funcione, desinstala el servicio en la Mac para que nunca
vuelva a arrancar: `brew services stop cloudflared` (ya hecho) y
`pm2 delete coffee-pos && pm2 save`.

## 6. Respaldo automático

`scripts\windows\respaldo.ps1` hace lo mismo que el script de la Mac: un
`pg_dump` con fecha y copia de las fotos nuevas. Por defecto guarda en
`%USERPROFILE%\OneDrive\Respaldos coffee-pos` (se sube a la nube si OneDrive
está activo) y borra los `.dump` de más de 30 días. Pruébalo a mano:

```powershell
cd C:\coffee-pos
powershell -ExecutionPolicy Bypass -File scripts\windows\respaldo.ps1
```

Otro destino o días: `-Destino "D:\Respaldos" -Dias 60`. El resultado
queda en `respaldo.log` dentro del destino.

Programarlo diario a las 23:30 (PowerShell como administrador; cambia la
hora al cierre del café):

```powershell
$accion = New-ScheduledTaskAction -Execute "powershell.exe" -Argument '-NoProfile -ExecutionPolicy Bypass -File "C:\coffee-pos\scripts\windows\respaldo.ps1"'
$cuando = New-ScheduledTaskTrigger -Daily -At 23:30
$ajustes = New-ScheduledTaskSettingsSet -StartWhenAvailable -WakeToRun
Register-ScheduledTask -TaskName "Coffee POS respaldo" -Action $accion -Trigger $cuando -Settings $ajustes -User $env:USERNAME -RunLevel Highest
```

Con `-StartWhenAvailable`, si la PC estaba apagada a esa hora el respaldo
corre al prenderla. Al registrarla con tu usuario, OneDrive y
`%USERPROFILE%` son los tuyos. Si Windows pide que la tarea corra "aunque el
usuario no haya iniciado sesión", acéptalo y da tu contraseña.

**Restaurar** un respaldo (p. ej. en otra PC):

```powershell
createdb -U postgres nomada_pos
pg_restore -U postgres -d nomada_pos --no-owner "nomada_pos_AAAA-MM-DD_HHmm.dump"
```

y copia la carpeta `fotos` del respaldo a la carpeta de subidas.

## 7. Desplegar una versión nueva (en Windows)

Igual que en la Mac, cambiando pm2 por NSSM:

1. Respaldo: `powershell -ExecutionPolicy Bypass -File scripts\windows\respaldo.ps1`.
2. `git pull`, luego `npm ci` si cambió `package-lock.json`.
3. `npx prisma migrate deploy`.
4. `npx prisma generate` y `npm run build`, luego `nssm restart coffee-pos`
   (PowerShell como administrador).

Igual que en la Mac: **nunca compilar una rama en `C:\coffee-pos` fuera de
un despliegue** — el servicio sirve desde ahí y `next build` borra `.next`
al empezar.

## Notas

- `npm start` ya funciona en Windows: `server.js` fija `NODE_ENV=production`
  él mismo (antes lo hacía el script con `NODE_ENV=production node …`, que
  solo funciona en Mac/Linux). `npm run loyalty:convert` usa `tsx` por lo
  mismo.
- La suite e2e (`npm run test:e2e`) sigue pensada para Mac/Linux
  (`e2e/prepare-db.mjs` usa sintaxis de bash); en Windows se puede correr
  desde WSL. El POS en sí no la necesita.
- Impresión de tickets: se imprime desde el navegador de cada dispositivo,
  así que no depende de qué máquina sea el servidor.
