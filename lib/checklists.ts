import "server-only";
import { prisma } from "./prisma";
import { zonedDateKey } from "./time";
import {
  isChecklistFrequency,
  periodKeyFor,
  periodLabel,
  progress,
  recentPeriods,
  type ChecklistFrequency,
} from "./checklists-shared";

// Checklists del negocio. Se marcan en /checklists (cualquier empleado con
// sesión) y se editan en Administración → Checklists. Guía:
// docs/checklists.md.

export function checklistTodayKey() {
  return zonedDateKey(new Date());
}

async function activeChecklists() {
  const rows = await prisma.checklist.findMany({
    where: { isActive: true },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    include: { items: { where: { isActive: true }, orderBy: { sortOrder: "asc" } } },
  });
  return rows.flatMap((c) => (isChecklistFrequency(c.frequency) ? [{ ...c, frequency: c.frequency }] : []));
}

export type TodayChecklist = Awaited<ReturnType<typeof getTodayChecklists>>[number];

// Las listas activas con lo marcado en su periodo actual.
export async function getTodayChecklists(todayKey = checklistTodayKey()) {
  const lists = await activeChecklists();
  const itemIds = lists.flatMap((l) => l.items.map((i) => i.id));
  const periods = [...new Set(lists.map((l) => periodKeyFor(l.frequency, todayKey)))];
  const checks = itemIds.length
    ? await prisma.checklistCheck.findMany({
        where: { itemId: { in: itemIds }, periodKey: { in: periods } },
        include: { employee: { select: { name: true } } },
      })
    : [];
  return lists.map((l) => {
    const periodKey = periodKeyFor(l.frequency, todayKey);
    const mine = new Map(checks.filter((c) => c.periodKey === periodKey).map((c) => [c.itemId, c]));
    const items = l.items.map((i) => {
      const check = mine.get(i.id);
      return {
        id: i.id,
        label: i.label,
        checkedBy: check?.employee.name ?? null,
        checkedAt: check?.checkedAt.toISOString() ?? null,
      };
    });
    return {
      id: l.id,
      name: l.name,
      frequency: l.frequency,
      periodKey,
      periodLabel: periodLabel(l.frequency, periodKey, todayKey),
      items,
      ...progress(items.length, items.filter((i) => i.checkedBy).length),
    };
  });
}

// Para el Resumen de Administración.
export async function getChecklistSummary(todayKey = checklistTodayKey()) {
  return (await getTodayChecklists(todayKey)).map(({ id, name, done, total, complete }) => ({ id, name, done, total, complete }));
}

// Administración → Checklists: todas las listas (también las apagadas) y
// el historial de los últimos periodos.
export async function getChecklistAdmin(todayKey = checklistTodayKey()) {
  const rows = await prisma.checklist.findMany({
    orderBy: [{ isActive: "desc" }, { sortOrder: "asc" }, { createdAt: "asc" }],
    include: { items: { where: { isActive: true }, orderBy: { sortOrder: "asc" } } },
  });
  const lists = rows.flatMap((c) => (isChecklistFrequency(c.frequency) ? [{ ...c, frequency: c.frequency as ChecklistFrequency }] : []));
  const allPeriods = [...new Set(lists.flatMap((l) => recentPeriods(l.frequency, todayKey)))];
  const checks = await prisma.checklistCheck.findMany({
    where: { periodKey: { in: allPeriods }, item: { checklistId: { in: lists.map((l) => l.id) } } },
    select: { periodKey: true, checkedAt: true, item: { select: { checklistId: true, isActive: true } }, employee: { select: { name: true } } },
    orderBy: { checkedAt: "asc" },
  });
  return lists.map((l) => {
    const total = l.items.length;
    const history = recentPeriods(l.frequency, todayKey).map((periodKey) => {
      // Cuenta solo los puntos vigentes: así un punto quitado no infla el avance.
      const inPeriod = checks.filter((c) => c.item.checklistId === l.id && c.periodKey === periodKey && c.item.isActive);
      const people = [...new Set(inPeriod.map((c) => c.employee.name))];
      return {
        periodKey,
        label: periodLabel(l.frequency, periodKey, todayKey),
        people,
        lastAt: inPeriod.at(-1)?.checkedAt.toISOString() ?? null,
        ...progress(total, inPeriod.length),
      };
    });
    return {
      id: l.id,
      name: l.name,
      frequency: l.frequency,
      isActive: l.isActive,
      items: l.items.map((i) => i.label),
      history,
    };
  });
}
