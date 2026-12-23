import { retryPendingWhatsApp } from "./whatsapp";
import { runDailyWhatsApp } from "./whatsapp-notify";
import { processStockAlerts } from "./stock-alerts";
import { processAbandonedCarts } from "./saved-carts";
import { pruneStoreEvents } from "./store-analytics";
import { processOrderSurveys } from "./reviews";

// Cada minuto: reintenta los WhatsApp pendientes y, una vez al día desde la
// hora configurada, manda recordatorios y cumpleaños (lib/whatsapp-notify.ts);
// los "Avísame cuando llegue" que ya tienen existencia (lib/stock-alerts.ts)
// y los carritos sin terminar (lib/saved-carts.ts).
// Sin WhatsApp conectado no hace nada. Ver instrumentation.ts.
const FIRST_RUN_DELAY_MS = 30_000;
const INTERVAL_MS = 60_000;

let started = false;
let running = false;
// Limpieza de la analítica de la tienda: una vez al día (en memoria; al
// reiniciar corre de nuevo, no pasa nada).
let lastPrune = 0;

async function run() {
  if (running) return;
  running = true;
  try {
    await retryPendingWhatsApp();
    const daily = await runDailyWhatsApp();
    if (daily.ran) console.log(`[whatsapp] Envío diario: ${daily.reminders} recordatorio(s), ${daily.birthdays} cumpleaños.`);
    const alerts = await processStockAlerts();
    if (alerts > 0) console.log(`[whatsapp] Avísame cuando llegue: ${alerts} aviso(s).`);
    const carts = await processAbandonedCarts();
    if (carts > 0) console.log(`[whatsapp] Carritos sin terminar: ${carts} recordatorio(s).`);
    const surveys = await processOrderSurveys();
    if (surveys > 0) console.log(`[whatsapp] Encuesta después de la entrega: ${surveys} mensaje(s).`);
    if (Date.now() - lastPrune > 24 * 60 * 60 * 1000) {
      lastPrune = Date.now();
      const pruned = await pruneStoreEvents();
      if (pruned > 0) console.log(`[tienda] Analítica: ${pruned} evento(s) viejos borrados.`);
    }
  } catch (err) {
    console.error("[whatsapp] Falló la tarea de fondo:", err);
  } finally {
    running = false;
  }
}

export function startWhatsAppScheduler() {
  if (started) return;
  started = true;
  setTimeout(run, FIRST_RUN_DELAY_MS).unref();
  setInterval(run, INTERVAL_MS).unref();
}
