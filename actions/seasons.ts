"use server";

import { revalidatePath } from "next/cache";
import { moveToTrash } from "@/lib/trash";
import { snapshotRow } from "@/lib/trash-shared";
import { safeAction } from "@/lib/safe-action";
import { prisma } from "@/lib/prisma";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { assertSessionEmployee } from "@/lib/session";
import { requireAdminRole, requirePermission } from "@/lib/permissions";
import { SEASONS_HREF, parseSeasonInput, type SeasonInput } from "@/lib/seasons-shared";

async function requireSeasonEditor(employeeId: string) {
  await assertSessionEmployee(employeeId);
  await requirePermission(employeeId, DEFAULT_BRANCH_ID, "PROMOCION_GESTIONAR");
  await requireAdminRole(employeeId, DEFAULT_BRANCH_ID);
}

function refresh() {
  revalidatePath(SEASONS_HREF);
  revalidatePath("/administracion");
}

export const saveSeason = safeAction(async function saveSeason(input: { employeeId: string; seasonId?: string | null } & SeasonInput) {
  await requireSeasonEditor(input.employeeId);
  const data = parseSeasonInput(input);
  const row = { ...data, notes: data.notes || null };
  if (input.seasonId) {
    const updated = await prisma.season.updateMany({ where: { id: input.seasonId }, data: row });
    if (updated.count === 0) throw new Error("La temporada ya no existe.");
  } else {
    await prisma.season.create({ data: row });
  }
  refresh();
});

export const setSeasonActive = safeAction(async function setSeasonActive(input: { employeeId: string; seasonId: string; isActive: boolean }) {
  await requireSeasonEditor(input.employeeId);
  await prisma.season.updateMany({ where: { id: input.seasonId }, data: { isActive: input.isActive } });
  refresh();
});

export const deleteSeason = safeAction(async function deleteSeason(input: { employeeId: string; seasonId: string }) {
  await requireSeasonEditor(input.employeeId);
  const season = await prisma.season.findUnique({ where: { id: input.seasonId } });
  if (season) {
    await prisma.$transaction(async (tx) => {
      await tx.season.delete({ where: { id: season.id } });
      await moveToTrash(tx, {
        kind: "TEMPORADA",
        entityId: season.id,
        label: season.name,
        detail: `${season.startDay}/${season.startMonth} al ${season.endDay}/${season.endMonth}`,
        data: snapshotRow(season),
        actorId: input.employeeId,
      });
    });
  }
  refresh();
});
