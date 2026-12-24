import { expect, test } from "@playwright/test";
import { db, loginAdmin } from "./helpers";
import { addDaysToKey, zonedDateKey, zonedStartOfDay } from "../lib/time";
import { WEEKDAY_NAMES, weekdayOf } from "../lib/peak-hours-shared";
import { DEFAULT_BRANCH_ID as BRANCH } from "../lib/constants";

// Reportes → Horas pico: mapa de calor por día y hora, horas para reforzar y
// tabla por cajero. Las ventas de prueba van a las 5:00, hora en que las
// demás pruebas no venden.
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const day = addDaysToKey(zonedDateKey(new Date()), -3);
const weekday = weekdayOf(day);

test.beforeAll(async () => {
  const employee = await db.employee.create({ data: { name: `Cajera Pico ${STAMP}`, isActive: false } });
  const at = (minute: number) => new Date(zonedStartOfDay(day).getTime() + (5 * 60 + minute) * 60 * 1000);
  const shift = await db.shift.create({
    data: { branchId: BRANCH, type: "MATUTINO", status: "CERRADO", cashierId: employee.id, openedAt: at(0), closedAt: at(59) },
  });
  for (let i = 0; i < 8; i++) {
    await db.sale.create({
      data: { branchId: BRANCH, shiftId: shift.id, employeeId: employee.id, subtotal: 50, total: 50, createdAt: at(i * 5) },
    });
  }
});

test("mapa de calor, horas fuertes y tabla por cajero", async ({ page }) => {
  await loginAdmin(page);
  await page.goto("/reportes?view=estadisticas");
  await page.getByRole("link", { name: "Horas pico" }).click();
  await expect(page.getByRole("heading", { name: "Horas pico" })).toBeVisible();

  // 8 ventas en 4 semanas: 2 por semana en ese día a las 5.
  const slot = `${WEEKDAY_NAMES[weekday]} de 5:00 a 6:00`;
  const cell = page.getByRole("table", { name: "Ventas por día y hora" }).getByRole("cell", { name: new RegExp(`^${slot}: 2 ventas por semana, \\$100\\.00, 1 cajero`) });
  await expect(cell).toHaveText("2");

  const row = page.getByRole("table", { name: "Ventas por cajero" }).getByRole("row").filter({ hasText: `Cajera Pico ${STAMP}` });
  // Ventas, importe, ticket, horas con ventas, ventas por hora, sus horas.
  await expect(row).toContainText("8");
  await expect(row).toContainText("$400.00");
  await expect(row).toContainText("$50.00");
  await expect(row).toContainText("5:00");

  // A 8 semanas el promedio baja a la mitad.
  await page.getByRole("link", { name: "8 semanas" }).click();
  await expect(page).toHaveURL(/dias=56/);
  await expect(
    page.getByRole("table", { name: "Ventas por día y hora" }).getByRole("cell", { name: new RegExp(`^${slot}: 1 ventas por semana`) })
  ).toHaveText("1");
});
