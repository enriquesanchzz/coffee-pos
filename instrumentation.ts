// Next.js llama register() una vez al arrancar el servidor (pm2 → next
// start). Aquí se programan las tareas de fondo del POS: los cupones de
// cumpleaños (lib/birthdays.ts), los WhatsApp automáticos
// (lib/whatsapp-scheduler.ts) y los pagos en línea
// (lib/online-payments-scheduler.ts). También se empieza a guardar el registro de
// errores (lib/error-log.ts → Administración → Errores).
import type { Instrumentation } from "next";

export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  if (process.env.ERROR_LOG !== "off") {
    const { installConsoleCapture } = await import("./lib/error-log");
    installConsoleCapture();
  }
  if (process.env.BIRTHDAY_SCHEDULER !== "off") {
    const { startBirthdayScheduler } = await import("./lib/birthday-scheduler");
    startBirthdayScheduler();
  }
  if (process.env.WHATSAPP_SCHEDULER !== "off") {
    const { startWhatsAppScheduler } = await import("./lib/whatsapp-scheduler");
    startWhatsAppScheduler();
  }
  if (process.env.ONLINE_PAYMENTS_SCHEDULER !== "off") {
    const { startOnlinePaymentsScheduler } = await import("./lib/online-payments-scheduler");
    startOnlinePaymentsScheduler();
  }
}

// Errores al mostrar una página o en una ruta de la API.
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.ERROR_LOG === "off") return;
  const { recordRequestError } = await import("./lib/error-log");
  await recordRequestError(err, request, context);
};
