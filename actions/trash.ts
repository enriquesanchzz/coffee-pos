"use server";

import { revalidatePath } from "next/cache";
import { safeAction } from "@/lib/safe-action";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { requirePasswordSession, SessionExpiredError } from "@/lib/session";
import { requireAdminRole } from "@/lib/permissions";
import { recordAudit } from "@/lib/audit";
import { purgeTrashItem, restoreTrashItem } from "@/lib/trash";
import { TRASH_HREF, TRASH_KINDS, isTrashKind } from "@/lib/trash-shared";

async function requireActor() {
  const actor = await requirePasswordSession();
  if (!actor) throw new SessionExpiredError("Necesitas iniciar sesión de Administración para hacer esto.", "/administracion/login?error=sesion");
  await requireAdminRole(actor.id, DEFAULT_BRANCH_ID);
  return actor;
}

function revalidateAll() {
  for (const path of [TRASH_HREF, "/productos", "/pos", "/inventario", "/compras/gastos", "/promociones/temporadas", "/configuracion/colecciones", "/clientes"]) {
    revalidatePath(path);
  }
  revalidatePath("/tienda", "layout");
}

export const restoreFromTrash = safeAction(async function restoreFromTrash(input: { id: string }) {
  const actor = await requireActor();
  const restored = await restoreTrashItem(String(input.id ?? ""));
  await recordAudit({
    action: "papelera.restaurar",
    actorId: actor.id,
    summary: `Restauró ${TRASH_KINDS[restored.kind].toLowerCase()}: ${restored.label}`,
    entityType: "TrashItem",
    entityId: String(input.id),
  });
  revalidateAll();
  return restored;
});

export const deleteFromTrashForever = safeAction(async function deleteFromTrashForever(input: { id: string }) {
  const actor = await requireActor();
  const item = await purgeTrashItem(String(input.id ?? ""));
  if (!item) throw new Error("Eso ya no está en la papelera.");
  await recordAudit({
    action: "papelera.borrar",
    actorId: actor.id,
    summary: `Borró para siempre ${isTrashKind(item.kind) ? TRASH_KINDS[item.kind].toLowerCase() : "algo"}: ${item.label}`,
    entityType: item.kind,
    entityId: item.entityId,
  });
  revalidateAll();
});
