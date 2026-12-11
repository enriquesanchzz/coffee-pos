# Pruebas e2e

Suite de regresión con Playwright + axe-core. Corre contra un **build de
producción** y una base PostgreSQL de prueba (`nomada_pos_test` por
defecto), separada de la de desarrollo. Antes de cada corrida se le aplican
las migraciones y los seeds (ambos no destructivos); las pruebas usan
nombres únicos y comparan diferencias, así que la base no necesita estar
vacía.

```bash
npm run build
npm run test:e2e
```

**Nunca en `~/coffee-pos`**: esa carpeta es producción (pm2 sirve su
build). Córrela en un worktree (p. ej. `~/coffee-pos-auditoria`) cuyo `.env`
apunte a la base de prueba. La configuración se niega a correr si la base
no termina en `_test`.

Pruebas unitarias (sin base ni build): `npm run test:unit`. CI
(`.github/workflows/ci.yml`) corre tipos, ESLint y las unitarias en cada
push y pull request.

Variables opcionales:

| Variable | Default | Para qué |
|---|---|---|
| `E2E_DATABASE_URL` | el `DATABASE_URL` del `.env` de la carpeta | Base de prueba; su nombre debe terminar en `_test` |
| `E2E_PORT` | `3100` | Puerto del servidor de prueba |
| `PW_CHROMIUM_PATH` | — | Chromium ya instalado (si no se usa `npx playwright install`) |
