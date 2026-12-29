# Reglas del proyecto

## Dónde corre
- Producción: computadora Windows 10, carpeta `C:\PataDePerro\app`, PostgreSQL 17, Node 24. Corre con el Programador de tareas (`PataDePerro-POS`, `PataDePerro-Tunel`, `PataDePerro-Respaldo`, `PataDePerro-Actualizar`), no con pm2.
- La Mac es solo desarrollo. Las tablets y celulares entran a la computadora Windows por la red local.

## Merge a `main` = publicar
- Windows revisa `main` y publica solo cuando la CI pasa, con la tienda cerrada.
- Trabaja siempre en una rama con pull request. Nunca hagas push directo a `main`.
- Nunca hagas merge sin que el dueño lo pida en ese momento.
- Antes del pull request corre `npm run typecheck`, `npx eslint . --max-warnings 0` y `npm run test:unit`.

## Prohibido en la Mac
- No prender el proceso `coffee-pos` de pm2 ni `cloudflared`: habría dos sistemas activos y ventas en dos bases.
- No modificar, migrar, sembrar ni borrar la base `nomada_pos` ni `~/.coffee-pos-data`: guardan datos que quizá falte pasar a Windows.
- Para desarrollar y probar, usar solo una base de pruebas cuyo nombre termine en `_test`, o la copia sandbox. Revisar `DATABASE_URL` antes de cualquier comando de Prisma.

## El código debe funcionar en Windows y en la CI de Linux
- Rutas con `node:path` y `node:os`; nada de `/Users/...`, `/tmp` ni `~` escritos a mano.
- No depender de `lp`, `launchctl`, `pm2`, `brew`, `bash` ni otros comandos de Mac o Linux en el código de la app.
- El servidor arranca con `node --env-file=C:\PataDePerro\servidor.env server.js`. `npm start` no funciona en Windows.
- Las fotos se guardan en la carpeta `UPLOAD_DIR`.
- El servidor solo puede escribir en las fotos y en `.next`. No guardar archivos en otras carpetas del proyecto.

## Base de datos
- Las migraciones se aplican solas al publicar y no se deshacen si se regresa a la versión anterior. Deben ser compatibles con la versión anterior: agregar primero y quitar columnas o tablas en una publicación posterior.
- Avisar claramente en el pull request si trae migraciones o si necesita una variable de entorno nueva. Las variables se agregan a mano en Windows antes del merge.

## Rutas públicas
- Una ruta pública nueva necesita dos cambios: `PUBLIC_PATHS` o `PUBLIC_POST_PATHS` en `server.js`, y el `path` de `C:\PataDePerro\tunel\config.yml` en Windows. El segundo es manual: anotarlo en el pull request.

## Secretos
- Nunca subir `.env`, contraseñas, respaldos ni la credencial del túnel.
