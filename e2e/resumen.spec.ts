import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { DEFAULT_BRANCH_ID as BRANCH } from "../lib/constants";
import { ADMIN_MODULES } from "../lib/navigation";
import { formatCurrency } from "../lib/utils";
import { db, loginAdmin } from "./helpers";

// Rediseño, fase 9: Resumen de administración.

test("lo vendido hoy suma la venta nueva y cada pendiente lleva un solo botón", async ({ page }) => {
  const amount = async () => Number((await page.getByTestId("vendido-hoy").innerText()).match(/\$([\d,.]+)/)![1].replace(/,/g, ""));
  await loginAdmin(page);
  const before = await amount();
  const shift = await db.shift.findFirstOrThrow({ where: { branchId: BRANCH, status: "ABIERTO" } });
  const sale = await db.sale.create({
    data: { branchId: BRANCH, shiftId: shift.id, employeeId: shift.cashierId, orderType: "PARA_LLEVAR", status: "COMPLETADA", subtotal: 123, total: 123 },
  });
  try {
    await page.reload();
    await expect(page.getByTestId("vendido-hoy")).toContainText(formatCurrency(before + 123));
    await expect(page.getByTestId("vendido-hoy")).toContainText(/ventas? · promedio/);
    const pending = page.getByRole("region", { name: "Por atender" });
    for (const row of await pending.getByRole("listitem").all()) await expect(row.getByRole("link")).toHaveCount(1);
    await expect(page.getByText("Accesos rápidos")).toHaveCount(0);
  } finally {
    await db.sale.delete({ where: { id: sale.id } });
  }
});

for (const mode of ["claro", "oscuro"]) {
  test(`Resumen, Ajustes y pestañas sin fallas de accesibilidad (${mode})`, async ({ page }) => {
    test.slow();
    const { themeMode } = await db.branch.findUniqueOrThrow({ where: { id: BRANCH }, select: { themeMode: true } });
    await db.branch.update({ where: { id: BRANCH }, data: { themeMode: mode } });
    try {
      await loginAdmin(page);
      const routes = ["/administracion", "/administracion/ajustes", "/administracion/bitacora", "/configuracion/cobro", "/clientes/recordatorios", ADMIN_MODULES.find((m) => m.label === "Descuentos")!.href];
      for (const [width, height] of [
        [390, 844],
        [1180, 820],
      ]) {
        await page.setViewportSize({ width, height });
        for (const route of routes) {
          await page.goto(route);
          const axe = await new AxeBuilder({ page }).analyze();
          expect(axe.violations, `${route} ${width}`).toEqual([]);
        }
      }
    } finally {
      await db.branch.update({ where: { id: BRANCH }, data: { themeMode } });
    }
  });
}
