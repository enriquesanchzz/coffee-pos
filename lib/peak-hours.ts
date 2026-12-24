import "server-only";
import { prisma } from "./prisma";
import { DEFAULT_BRANCH_ID } from "./constants";
import { addDaysToKey, zonedClock, zonedDateKey, zonedStartOfDay } from "./time";
import { analyzePeakHours } from "./peak-hours-shared";

// Ventas cobradas de los últimos `days` días (hoy incluido), en la zona de
// la sucursal, analizadas por día de la semana, hora y cajero.
export async function getPeakHours(days: number) {
  const today = zonedDateKey(new Date());
  const from = zonedStartOfDay(addDaysToKey(today, -(days - 1)));
  const rows = await prisma.sale.findMany({
    where: { branchId: DEFAULT_BRANCH_ID, status: "COMPLETADA", createdAt: { gte: from } },
    select: { createdAt: true, total: true, employeeId: true, employee: { select: { name: true } } },
  });
  return analyzePeakHours(
    rows.map((s) => ({
      dateKey: zonedDateKey(s.createdAt),
      hour: zonedClock(s.createdAt).hour,
      total: s.total.toNumber(),
      employeeId: s.employeeId,
      employeeName: s.employee?.name ?? "Sin cajero",
    })),
    days
  );
}
