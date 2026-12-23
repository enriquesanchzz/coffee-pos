"use server";

import { revalidatePath } from "next/cache";
import { safeAction } from "@/lib/safe-action";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { getSessionEmployeeId, SessionExpiredError } from "@/lib/session";
import { requireAdminRole } from "@/lib/permissions";
import { followUpSurvey, moderateReview } from "@/lib/reviews";
import { OPINIONES_HREF } from "@/lib/reviews-shared";

// Clientes → Opiniones (lib/reviews.ts). Mismo acceso que la pantalla.
async function admin() {
  const employeeId = await getSessionEmployeeId();
  if (!employeeId) throw new SessionExpiredError("Tu sesión expiró. Vuelve a ingresar tu PIN.");
  await requireAdminRole(employeeId, DEFAULT_BRANCH_ID);
  return employeeId;
}

export const followUpSurveyAction = safeAction(async function followUpSurveyAction(input: { id: string; note?: string }) {
  const employeeId = await admin();
  await followUpSurvey(String(input.id), employeeId, typeof input.note === "string" ? input.note : null);
  revalidatePath(OPINIONES_HREF);
});

export const moderateReviewAction = safeAction(async function moderateReviewAction(input: {
  id: string;
  status: "PUBLICADA" | "OCULTA";
}) {
  const employeeId = await admin();
  if (input.status !== "PUBLICADA" && input.status !== "OCULTA") throw new Error("Acción inválida.");
  const { productId } = await moderateReview(String(input.id), input.status, employeeId);
  revalidatePath(OPINIONES_HREF);
  revalidatePath(`/tienda/producto/${productId}`);
});
