import { defineConfig, devices } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// Suite e2e de regresión (ver e2e/README.md). Corre contra un build de
// producción (`next start`) y una base PostgreSQL de prueba separada que
// e2e/prepare-db.mjs migra y siembra (sin borrar nada) en cada corrida —
// nunca contra la base de desarrollo. Se prepara dentro de webServer.command porque
// Playwright levanta el servidor antes que globalSetup.
const PORT = Number(process.env.E2E_PORT ?? 3100);
// Puerta pública de server.js (la que usa el túnel de Cloudflare).
export const PUBLIC_PORT = PORT + 1;
// Simulador de la API de WhatsApp de Meta (e2e/whatsapp.spec.ts).
export const WHATSAPP_MOCK_PORT = PORT + 97;
// Simulador del Incoming Webhook de Slack (e2e/slack.spec.ts).
export const SLACK_MOCK_PORT = PORT + 96;
// Simulador de la API de Clip (e2e/pago-en-linea.spec.ts).
export const CLIP_MOCK_PORT = PORT + 95;
// Base de prueba: E2E_DATABASE_URL o, si no está, el DATABASE_URL del .env
// de esta carpeta. Antes el valor por defecto era localhost:5432 con
// postgres/postgres, que en la Mac del café no existe (la base de prueba
// está en 5433): `npm run test:e2e` fallaba al preparar la base, antes de
// correr una sola prueba, y quedaba "failed" sin pruebas fallidas (25/11).
// Por seguridad solo se acepta una base cuyo nombre termine en _test.
function resolveE2EDatabaseUrl(): string {
  let url = process.env.E2E_DATABASE_URL;
  if (!url) {
    try {
      const line = readFileSync(join(__dirname, ".env"), "utf8")
        .split("\n")
        .find((l) => l.startsWith("DATABASE_URL="));
      url = line?.slice("DATABASE_URL=".length).trim().replace(/^["']|["']$/g, "");
    } catch {
      // Sin .env: se reporta abajo.
    }
  }
  const dbName = url ? new URL(url).pathname.replace(/^\//, "") : "";
  if (!url || !dbName.endsWith("_test")) {
    throw new Error(
      `Las pruebas e2e necesitan una base de PRUEBA (nombre terminado en _test); se encontró "${dbName || "ninguna"}". ` +
        "Define E2E_DATABASE_URL o usa un .env que apunte a la base de prueba. Nunca corras la suite contra producción."
    );
  }
  return url;
}
export const E2E_DATABASE_URL = resolveE2EDatabaseUrl();
// Varias pruebas llaman funciones de lib/ (cumpleaños, recordatorios,
// lealtad) que usan el cliente de Prisma por defecto: sin esto leían el
// DATABASE_URL del entorno (vacío en CI o en una terminal nueva → "Environment
// variable not found") o, peor, el de otra base. Siempre la de prueba.
process.env.DATABASE_URL = E2E_DATABASE_URL;

export default defineConfig({
  testDir: "./e2e",
  // Las pruebas comparten una sola base (turno abierto, inventario), así
  // que corren en serie para que una no altere el estado de otra a medias.
  workers: 1,
  fullyParallel: false,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: "es-MX",
    timezoneId: "America/Mexico_City",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    launchOptions: process.env.PW_CHROMIUM_PATH
      ? { executablePath: process.env.PW_CHROMIUM_PATH }
      : undefined,
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1366, height: 900 } } }],
  webServer: {
    command: `node e2e/prepare-db.mjs && PORT=${PORT} NODE_ENV=production node server.js`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 240_000,
    env: {
      DATABASE_URL: E2E_DATABASE_URL,
      PUBLIC_PORT: String(PUBLIC_PORT),
      WHATSAPP_API_BASE: `http://127.0.0.1:${WHATSAPP_MOCK_PORT}`,
      SLACK_WEBHOOK_BASE: `http://127.0.0.1:${SLACK_MOCK_PORT}`,
      CLIP_API_BASE: `http://127.0.0.1:${CLIP_MOCK_PORT}`,
      // Las pruebas disparan el envío diario a mano.
      WHATSAPP_SCHEDULER: "off",
      ONLINE_PAYMENTS_SCHEDULER: "off",
      // "Combínalo con" sin caché: cada prueba ve sus propias ventas.
      COMPLEMENT_CACHE_SECONDS: "0",
      // Todas las pruebas piden desde 127.0.0.1: más que los 6 por hora reales.
      STORE_ORDERS_PER_IP_HOUR: "50",
    },
  },
});
