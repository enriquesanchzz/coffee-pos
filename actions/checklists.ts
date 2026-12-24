"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { safeAction } from "@/lib/safe-action";
import { prisma } from "@/lib/prisma";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { assertSessionEmployee, requirePasswordSession, SessionExpiredError } from "@/lib/session";
import { requirePermission } from "@/lib/permissions";
import { checklistTodayKey } from "@/lib/checklists";
import {
  CHECKLISTS_ADMIN_HREF,
  CHECKLISTS_HREF,
  isChecklistFrequency,
  parseChecklistInput,
  periodKeyFor,
  planItemChanges,
} from "@/lib/checklists-shared";

function revalidateAll() {
  revalidatePath(CHECKLISTS_HREF);
  revalidatePath(CHECKLISTS_ADMIN_HREF);
  revalidatePath("/administracion");
}

// Marcar o desmarcar un punto en el periodo actual (hoy o esta semana).
// Cualquier empleado con sesión del POS.
export const setChecklistItemChecked = safeAction(async function setChecklistItemChecked(input: {
  employeeId: string;
  itemId: string;
  checked: boolean;
}) {
  await assertSessionEmployee(input.employeeId);
  const item = await prisma.checklistItem.findUnique({
    where: { id: input.itemId },
    select: { isActive: true, checklist: { select: { isActive: true, frequency: true } } },
  });
  if (!item || !item.isActive || !item.checklist.isActive || !isChecklistFrequency(item.checklist.frequency)) {
    throw new Error("Ese punto ya no está en la lista. Recarga la página.");
  }
  const periodKey = periodKeyFor(item.checklist.frequency, checklistTodayKey());
  if (input.checked) {
    try {
      await prisma.checklistCheck.create({ data: { itemId: input.itemId, periodKey, employeeId: input.employeeId } });
    } catch (err) {
      // Ya lo había marcado alguien más: se queda su marca.
      if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002")) throw err;
    }
  } else {
    await prisma.checklistCheck.deleteMany({ where: { itemId: input.itemId, periodKey } });
  }
  revalidateAll();
});

async function requireConfigActor() {
  const actor = await requirePasswordSession();
  if (!actor) {
    throw new SessionExpiredError("Necesitas iniciar sesión de Administración para hacer esto.", "/administracion/login?error=sesion");
  }
  await requirePermission(actor.id, DEFAULT_BRANCH_ID, "CONFIGURACION_SISTEMA_GESTIONAR");
  return actor;
}

// Crear o editar una lista. Un punto con el mismo texto conserva su
// historial; los que se quitan se desactivan.
export const saveChecklist = safeAction(async function saveChecklist(input: {
  id?: string | null;
  name: string;
  frequency: string;
  items: string;
}) {
  await requireConfigActor();
  const data = parseChecklistInput(input);
  await prisma.$transaction(async (tx) => {
    let checklistId = input.id ?? null;
    if (checklistId) {
      const updated = await tx.checklist.updateMany({ where: { id: checklistId }, data: { name: data.name, frequency: data.frequency } });
      if (updated.count === 0) throw new Error("Esa lista ya no existe.");
    } else {
      const last = await tx.checklist.aggregate({ _max: { sortOrder: true } });
      checklistId = (
        await tx.checklist.create({
          data: { name: data.name, frequency: data.frequency, sortOrder: (last._max.sortOrder ?? -1) + 1 },
          select: { id: true },
        })
      ).id;
    }
    const existing = await tx.checklistItem.findMany({ where: { checklistId, isActive: true }, select: { id: true, label: true } });
    const plan = planItemChanges(existing, data.items);
    for (const k of plan.keep) await tx.checklistItem.update({ where: { id: k.id }, data: { label: k.label, sortOrder: k.sortOrder } });
    if (plan.create.length) await tx.checklistItem.createMany({ data: plan.create.map((c) => ({ ...c, checklistId: checklistId! })) });
    if (plan.remove.length) await tx.checklistItem.updateMany({ where: { id: { in: plan.remove } }, data: { isActive: false } });
  });
  revalidateAll();
});

export const setChecklistActive = safeAction(async function setChecklistActive(input: { id: string; active: boolean }) {
  await requireConfigActor();
  const updated = await prisma.checklist.updateMany({ where: { id: input.id }, data: { isActive: input.active === true } });
  if (updated.count === 0) throw new Error("Esa lista ya no existe.");
  revalidateAll();
});
