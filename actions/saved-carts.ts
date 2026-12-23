"use server";

import { revalidatePath } from "next/cache";
import { safeAction } from "@/lib/safe-action";
import { prisma } from "@/lib/prisma";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { getSessionEmployeeId, SessionExpiredError } from "@/lib/session";
import { requireAdminRole } from "@/lib/permissions";
import { processAbandonedCarts } from "@/lib/saved-carts";

async function requireStaff() {
  const employeeId = await getSessionEmployeeId();
  if (!employeeId) throw new SessionExpiredError("Tu sesión expiró. Vuelve a ingresar tu PIN.");
  await requireAdminRole(employeeId, DEFAULT_BRANCH_ID);
  return employeeId;
}

// Clientes → Carritos (lib/saved-carts.ts). "RECORDADO": se abrió su
// WhatsApp con el mensaje. "QUITADO": no se le recordará.
export const resolveSavedCart = safeAction(async function resolveSavedCart(input: {
  id: string;
  action: "RECORDADO" | "QUITADO";
}) {
  const employeeId = await requireStaff();
  if (input.action !== "RECORDADO" && input.action !== "QUITADO") throw new Error("Acción inválida.");
  const now = new Date();
  const updated = await prisma.savedCart.updateMany({
    where: { id: input.id, orderedAt: null, dismissedAt: null, remindedAt: null },
    data:
      input.action === "RECORDADO"
        ? { remindedAt: now, remindedHow: "A_MANO", remindedById: employeeId }
        : { dismissedAt: now, remindedById: employeeId },
  });
  if (updated.count === 0) throw new Error("Ese carrito ya se había atendido.");
  revalidatePath("/clientes/carritos");
});

export const sendCartRemindersNow = safeAction(async function sendCartRemindersNow(): Promise<number> {
  await requireStaff();
  const sent = await processAbandonedCarts({ force: true });
  revalidatePath("/clientes/carritos");
  return sent;
});
