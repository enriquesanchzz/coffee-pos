import { retryPendingWhatsApp } from "./whatsapp";
import { runDailyWhatsApp } from "./whatsapp-notify";

// Cada minuto: reintenta los WhatsApp pendientes y, una vez al día desde la
// hora configurada, manda recordatorios y cumpleaños (lib/whatsapp-notify.ts).
// Sin WhatsApp conectado no hace nada. Ver instrumentation.ts.
const FIRST_RUN_DELAY_MS = 30_000;
const INTERVAL_MS = 60_000;

let started = false;
let running = false;

async function run() {
  if (running) return;
  running = true;
  try {
    await retryPendingWhatsApp();
    const daily = await runDailyWhatsApp();
    if (daily.ran) console.log(`[whatsapp] Envío diario: ${daily.reminders} recordatorio(s), ${daily.birthdays} cumpleaños.`);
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
