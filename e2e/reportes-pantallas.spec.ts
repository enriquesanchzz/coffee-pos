import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { db, loginAdmin } from "./helpers";
import { monthRange, shiftMonth } from "../lib/expense-shared";
import { MIN_SALES_FOR_STAFFING } from "../lib/peak-hours-shared";
import { addDaysToKey, zonedDateKey, zonedStartOfDay } from "../lib/time";

// Reportes: periodo en pastillas, la resta de Utilidad y el aviso de Horas
// pico con pocas ventas.
const money = (text: string) => Number(text.replace("−", "-").replace(/[$,]/g, ""));
const amount = async (page: Page, testId: string) => money(await page.getByTestId(testId).innerText());

const PAGES = [
  "/reportes?view=utilidad",
  "/reportes?view=estadisticas",
  "/reportes/horas",
  "/reportes/tienda",
  "/reportes?view=clientes",
  "/reportes?view=lealtad",
  "/reportes?view=inventario",
  "/reportes?view=recetas",
  "/reportes/conciliacion",
];

test("el periodo se elige con un toque y queda en la dirección", async ({ page }) => {
  await loginAdmin(page);
  await page.goto("/reportes?view=estadisticas");
  const periods = page.getByRole("navigation", { name: "Periodo" });
  await expect(periods.getByRole("link", { name: "30 días" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByLabel("Desde")).toBeHidden();

  const last = monthRange(shiftMonth(zonedDateKey(new Date()).slice(0, 7), -1));
  await periods.getByRole("link", { name: "Mes pasado" }).click();
  await expect(page).toHaveURL(`/reportes?view=estadisticas&from=${last.from}&to=${last.to}`);
  await expect(periods.getByRole("link", { name: "Mes pasado" })).toHaveAttribute("aria-current", "page");

  // "Elegir fechas" parte de lo que se está viendo.
  await periods.getByRole("button", { name: "Elegir fechas" }).click();
  await expect(page.getByLabel("Desde")).toHaveValue(last.from);
  const to = addDaysToKey(last.from, 4);
  await page.getByLabel("Hasta").fill(to);
  await page.getByRole("button", { name: "Ver", exact: true }).click();
  await expect(page).toHaveURL(`/reportes?view=estadisticas&from=${last.from}&to=${to}`);
  await expect(periods.getByRole("button", { name: "Elegir fechas" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("list", { name: "Ventas por día" }).or(page.getByText("No hay ventas en este periodo.").first())).toBeVisible();

  await periods.getByRole("link", { name: "30 días" }).click();
  await expect(page).toHaveURL("/reportes?view=estadisticas");
  await expect(page.getByLabel("Desde")).toBeHidden();
});

test("Utilidad resta paso a paso hasta la utilidad neta", async ({ page }) => {
  await loginAdmin(page);
  const today = zonedDateKey(new Date());
  // Una venta sin costo registrado, para que salga su renglón.
  const shift = await db.shift.findFirstOrThrow();
  const category = await db.productCategory.findFirstOrThrow();
  const product = await db.product.create({
    data: { name: `Sin costo ${Date.now()}`, categoryId: category.id, type: "REVENTA_DIRECTA", variants: { create: { name: "Única", price: 75 } } },
    include: { variants: true },
  });
  const sale = await db.sale.create({
    data: {
      branchId: shift.branchId,
      shiftId: shift.id,
      employeeId: shift.cashierId,
      subtotal: 75,
      total: 75,
      items: { create: { productVariantId: product.variants[0].id, quantity: 1, unitPrice: 75, lineTotal: 75 } },
    },
  });
  try {
    await page.goto(`/reportes?view=utilidad&from=${today}&to=${today}`);
    const sold = await amount(page, "utilidad-ingresos");
    const uncosted = await amount(page, "utilidad-sin-costo");
    const cost = await amount(page, "utilidad-costo");
    const margin = await amount(page, "utilidad-margen");
    const expenses = await amount(page, "utilidad-gastos");
    const net = await amount(page, "utilidad-neta-monto");
    expect(uncosted).toBeLessThanOrEqual(-75);
    // Cada renglón ya viene redondeado a centavos.
    expect(Math.abs(sold + uncosted + cost - margin)).toBeLessThan(0.03);
    expect(Math.abs(margin + expenses - net)).toBeLessThan(0.02);
  } finally {
    await db.saleItem.deleteMany({ where: { saleId: sale.id } });
    await db.sale.delete({ where: { id: sale.id } });
    await db.productVariant.deleteMany({ where: { productId: product.id } });
    await db.product.delete({ where: { id: product.id } });
  }
});

test("Horas pico: con pocas ventas avisa y no dice dónde reforzar", async ({ page }) => {
  await loginAdmin(page);
  const today = zonedDateKey(new Date());
  const from = zonedStartOfDay(addDaysToKey(today, -27));
  // Aparta las ventas del periodo para empezar en cero.
  const hidden = await db.sale.findMany({ where: { status: "COMPLETADA", createdAt: { gte: from } }, select: { id: true } });
  const ids = hidden.map((s) => s.id);
  await db.sale.updateMany({ where: { id: { in: ids } }, data: { status: "CANCELADA" } });
  const day = addDaysToKey(today, -2);
  const at = new Date(zonedStartOfDay(day).getTime() + 10.5 * 3_600_000);
  const { branchId, cashierId } = await db.shift.findFirstOrThrow();
  const shift = await db.shift.create({ data: { branchId, cashierId, type: "MATUTINO", status: "CERRADO", openedAt: at, closedAt: at } });
  const add = (count: number) =>
    db.sale.createMany({
      data: Array.from({ length: count }, () => ({
        branchId,
        shiftId: shift.id,
        employeeId: cashierId,
        subtotal: 10,
        total: 10,
        createdAt: at,
      })),
    });
  try {
    await add(MIN_SALES_FOR_STAFFING - 1);
    await page.goto("/reportes/horas");
    await expect(page.getByTestId("horas-aviso")).toContainText(`Son ${MIN_SALES_FOR_STAFFING - 1} ventas en 4 semanas`);
    await expect(page.getByText("Para reforzar")).toHaveCount(0);
    await add(1);
    await page.reload();
    await expect(page.getByTestId("horas-aviso")).toHaveCount(0);
    await expect(page.getByTestId("horas-reforzar")).toContainText(`${MIN_SALES_FOR_STAFFING} ventas con 1 persona cobrando`);
  } finally {
    await db.sale.deleteMany({ where: { shiftId: shift.id } });
    await db.shift.delete({ where: { id: shift.id } });
    await db.sale.updateMany({ where: { id: { in: ids } }, data: { status: "COMPLETADA" } });
  }
});

test("celular: el mapa de horas se desliza y el día queda fijo", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await loginAdmin(page);
  const shift = await db.shift.findFirstOrThrow();
  const day = addDaysToKey(zonedDateKey(new Date()), -4);
  // De 6 a 22 h: no cabe a lo ancho.
  const sales = await Promise.all(
    [6, 22].map((h) =>
      db.sale.create({
        data: { branchId: shift.branchId, shiftId: shift.id, employeeId: shift.cashierId, subtotal: 10, total: 10, createdAt: new Date(zonedStartOfDay(day).getTime() + (h + 0.5) * 3_600_000) },
      })
    )
  );
  try {
    await page.goto("/reportes/horas");
    const map = page.getByRole("region", { name: "Mapa de ventas por día y hora" });
    const label = map.getByRole("rowheader", { name: "Lun" });
    const before = await label.boundingBox();
    const moved = await map.evaluate((el) => {
      el.scrollLeft = el.scrollWidth;
      return el.scrollLeft;
    });
    expect(moved).toBeGreaterThan(50);
    expect(Math.abs((await label.boundingBox())!.x - before!.x)).toBeLessThan(6);
  } finally {
    await db.sale.deleteMany({ where: { id: { in: sales.map((s) => s.id) } } });
  }
});

for (const mode of ["claro", "oscuro"]) {
  test(`las nueve pantallas a 390 px, en ${mode}: sin cortes ni fallas de accesibilidad`, async ({ page }) => {
    test.slow();
    const branch = await db.branch.findFirstOrThrow();
    await db.branch.update({ where: { id: branch.id }, data: { themeMode: mode } });
    try {
      await page.setViewportSize({ width: 390, height: 844 });
      await loginAdmin(page);
      const problems: string[] = [];
      for (const url of PAGES) {
        await page.goto(url);
        await expect(page.getByRole("heading", { level: 1, name: "Reportes" })).toBeVisible();
        const extra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        if (extra > 1) problems.push(`${url}: +${extra}px`);
        const { violations } = await new AxeBuilder({ page }).analyze();
        for (const v of violations) if (v.impact === "critical" || v.impact === "serious") problems.push(`${url}: ${v.id} ${v.nodes[0].target.join(" ")}`);
      }
      expect(problems, problems.join("\n")).toEqual([]);
    } finally {
      await db.branch.update({ where: { id: branch.id }, data: { themeMode: branch.themeMode } });
    }
  });
}
