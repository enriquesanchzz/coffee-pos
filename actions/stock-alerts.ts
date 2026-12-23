"use server";

import { revalidatePath } from "next/cache";
import { safeAction } from "@/lib/safe-action";
import { prisma } from "@/lib/prisma";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { getSessionEmployeeId, SessionExpiredError } from "@/lib/session";
import { requireAdminRole } from "@/lib/permissions";
import { processStockAlerts } from "@/lib/stock-alerts";

// Clientes → Avísame (lib/stock-alerts.ts). "AVISADO": se abrió su WhatsApp
// con el mensaje. "QUITADO": ya no hace falta avisarle (lo compró en
// tienda, número equivocado…). Mismo acceso que la pantalla.
export const resolveStockAlert = safeAction(async function resolveStockAlert(input: {
  id: string;
  action: "AVISADO" | "QUITADO";
}) {
  const employeeId = await getSessionEmployeeId();
  if (!employeeId) throw new SessionExpiredError("Tu sesión expiró. Vuelve a ingresar tu PIN.");
  await requireAdminRole(employeeId, DEFAULT_BRANCH_ID);
  if (input.action !== "AVISADO" && input.action !== "QUITADO") throw new Error("Acción inválida.");

  const now = new Date();
  const updated = await prisma.stockAlert.updateMany({
    where: { id: input.id, notifiedAt: null, cancelledAt: null },
    data:
      input.action === "AVISADO"
        ? { notifiedAt: now, notifiedHow: "A_MANO", notifiedById: employeeId }
        : { cancelledAt: now, notifiedById: employeeId },
  });
  if (updated.count === 0) throw new Error("Ese aviso ya se había atendido.");
  revalidatePath("/clientes/avisame");
});

// "Mandar ahora" (con WhatsApp automático): sin esperar al siguiente minuto
// ni al horario.
export const sendStockAlertsNow = safeAction(async function sendStockAlertsNow(): Promise<number> {
  const employeeId = await getSessionEmployeeId();
  if (!employeeId) throw new SessionExpiredError("Tu sesión expiró. Vuelve a ingresar tu PIN.");
  await requireAdminRole(employeeId, DEFAULT_BRANCH_ID);
  const sent = await processStockAlerts({ force: true });
  revalidatePath("/clientes/avisame");
  return sent;
});
