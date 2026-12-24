"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { safeAction } from "@/lib/safe-action";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { getSessionEmployeeId, requirePasswordSession, SessionExpiredError } from "@/lib/session";
import { requireAdminRole } from "@/lib/permissions";
import { recordAudit } from "@/lib/audit";
import { recordSystemError } from "@/lib/error-log";
import { ERRORS_HREF } from "@/lib/error-log-shared";

async function requireActor() {
  const actor = await requirePasswordSession();
  if (!actor) throw new SessionExpiredError("Necesitas iniciar sesión de Administración para hacer esto.", "/administracion/login?error=sesion");
  await requireAdminRole(actor.id, DEFAULT_BRANCH_ID);
  return actor;
}

function refresh() {
  revalidatePath(ERRORS_HREF);
  revalidatePath("/administracion");
}

export const resolveSystemErrors = safeAction(async function resolveSystemErrors(input: { ids: string[] }) {
  const actor = await requireActor();
  const ids = (Array.isArray(input.ids) ? input.ids : []).filter((id) => typeof id === "string").slice(0, 500);
  if (ids.length === 0) return { count: 0 };
  const { count } = await prisma.systemError.updateMany({
    where: { id: { in: ids }, resolvedAt: null },
    data: { resolvedAt: new Date(), resolvedById: actor.id },
  });
  if (count > 0) {
    await recordAudit({ action: "errores.resolver", actorId: actor.id, summary: `Marcó ${count} error${count === 1 ? "" : "es"} como resuelto${count === 1 ? "" : "s"}`, entityType: "SystemError" });
  }
  refresh();
  return { count };
});

export const deleteResolvedSystemErrors = safeAction(async function deleteResolvedSystemErrors() {
  const actor = await requireActor();
  const { count } = await prisma.systemError.deleteMany({ where: { resolvedAt: { not: null } } });
  if (count > 0) {
    await recordAudit({ action: "errores.borrar", actorId: actor.id, summary: `Borró ${count} error${count === 1 ? "" : "es"} resuelto${count === 1 ? "" : "s"}`, entityType: "SystemError" });
  }
  refresh();
  return { count };
});

// "Probar el registro": provoca un error de programación dentro de una
// acción, que pasa por el mismo camino que uno real (safeAction →
// console.error → registro). Sirve para confirmar en el café que el
// registro funciona después de actualizar.
export const testSystemErrorLog = safeAction(async function testSystemErrorLog() {
  await requireActor();
  throw new TypeError("Prueba del registro de errores (provocada desde Administración → Errores)");
});

// Errores del navegador (app/error.tsx). Solo de empleados con sesión:
// los visitantes de la tienda no pueden llenar el registro.
export async function reportClientError(input: { message?: unknown; stack?: unknown; path?: unknown }) {
  try {
    if (!(await getSessionEmployeeId())) return;
    const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
    const message = text(input.message, 600);
    if (!message) return;
    await recordSystemError({ source: "NAVEGADOR", context: null, message, stack: text(input.stack, 4000) || null, path: text(input.path, 200) || null });
  } catch {
    // Reportar un error nunca debe causar otro.
  }
}
