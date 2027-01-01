import { cache } from "react";
import { getDueReminders } from "./reminders";
import { getAbandonedCarts } from "./saved-carts";
import { getBusinessSettings } from "./settings";
import { countReadyStockAlerts } from "./stock-alerts";

// Mensajes por mandar a los clientes, por pantalla de Clientes → Mensajes:
// es el número de sus pestañas.
export const getMessageCounts = cache(async (): Promise<Record<string, number>> => {
  const [reminders, stockAlerts, carts] = await Promise.all([
    getBusinessSettings().then((settings) => getDueReminders(settings)),
    countReadyStockAlerts(),
    getAbandonedCarts(),
  ]);
  return {
    "/clientes/recordatorios": reminders.length,
    "/clientes/avisame": stockAlerts,
    "/clientes/carritos": carts.length,
  };
});
