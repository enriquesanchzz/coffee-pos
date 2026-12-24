"use server";

import { revalidatePath } from "next/cache";
import { safeAction } from "@/lib/safe-action";
import { prisma } from "@/lib/prisma";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { getSessionEmployeeId, SessionExpiredError } from "@/lib/session";
import { requireAdminRole } from "@/lib/permissions";
import { FEEDBACK_HREF, FEEDBACK_NOTE_MAX, isFeedbackStatus, type FeedbackStatus } from "@/lib/feedback-shared";

// Clientes → Buzón: cambiar el estado y anotar qué se hizo. Mismo acceso
// que la pantalla.
export const updateFeedback = safeAction(async function updateFeedback(input: {
  id: string;
  status: FeedbackStatus;
  internalNote: string;
}) {
  const employeeId = await getSessionEmployeeId();
  if (!employeeId) throw new SessionExpiredError("Tu sesión expiró. Vuelve a ingresar tu PIN.");
  await requireAdminRole(employeeId, DEFAULT_BRANCH_ID);
  if (!isFeedbackStatus(input.status)) throw new Error("Estado inválido.");
  const note = typeof input.internalNote === "string" ? input.internalNote.trim() : "";
  if (note.length > FEEDBACK_NOTE_MAX) throw new Error(`La nota es muy larga (máximo ${FEEDBACK_NOTE_MAX} letras).`);
  if (input.status === "RESUELTO" && !note) throw new Error("Anota qué se hizo antes de marcarlo resuelto.");

  const current = await prisma.feedback.findUnique({ where: { id: input.id }, select: { status: true, resolvedAt: true } });
  if (!current) throw new Error("Ese mensaje ya no existe.");
  await prisma.feedback.update({
    where: { id: input.id },
    data: {
      status: input.status,
      internalNote: note || null,
      attendedById: employeeId,
      resolvedAt: input.status === "RESUELTO" ? (current.resolvedAt ?? new Date()) : null,
    },
  });
  revalidatePath(FEEDBACK_HREF);
  revalidatePath("/administracion");
});
