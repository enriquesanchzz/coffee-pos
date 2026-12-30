import { processOnlinePayments } from "./online-payments";

// Cada minuto revisa con Clip los pagos en línea pendientes
// (lib/online-payments.ts). Sin pagos pendientes no llama a nadie.
let started = false;
let running = false;

async function run() {
  if (running) return;
  running = true;
  try {
    await processOnlinePayments();
  } catch (err) {
    console.error("[clip] Falló la tarea de fondo:", err);
  } finally {
    running = false;
  }
}

export function startOnlinePaymentsScheduler() {
  if (started) return;
  started = true;
  setTimeout(run, 20_000).unref();
  setInterval(run, 60_000).unref();
}
