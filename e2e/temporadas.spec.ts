import { expect, test } from "@playwright/test";
import { db, loginAdmin } from "./helpers";
import { addDaysToKey, zonedDateKey, zonedStartOfDay } from "../lib/time";
import { MONTH_NAMES } from "../lib/seasons-shared";
import { DEFAULT_BRANCH_ID as BRANCH, DEFAULT_STOCK_LOCATION_ID as LOCATION } from "../lib/constants";

// Calendario de temporadas (Promociones → Temporadas): aviso anticipado en
// el Resumen, ventas del año pasado y lo más vendido contra lo que hay hoy.
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const EN_CURSO = `Feria Temporada ${STAMP}`;
const NUEVA = `Regreso Temporada ${STAMP}`;
const PRODUCT = `Mochila Temporada ${STAMP}`;

const today = zonedDateKey(new Date());
const md = (key: string) => ({ month: Number(key.slice(5, 7)), day: Number(key.slice(8, 10)) });

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  // En curso: de antier a dentro de 3 días (cada año).
  const start = md(addDaysToKey(today, -2));
  const end = md(addDaysToKey(today, 3));
  await db.season.create({
    data: { name: EN_CURSO, startMonth: start.month, startDay: start.day, endMonth: end.month, endDay: end.day, leadDays: 14, notes: "Mochilas y loncheras." },
  });

  // El año pasado, en esa misma temporada, se vendieron 400 mochilas; hoy hay 3.
  const category = await db.productCategory.create({ data: { name: `Temporada ${STAMP}`, businessUnit: "PET_SHOP" } });
  const product = await db.product.create({
    data: {
      name: PRODUCT,
      categoryId: category.id,
      type: "REVENTA_DIRECTA",
      isPerishable: false,
      variants: { create: [{ name: "Única", price: 10 }] },
      branchProducts: { create: { branchId: BRANCH } },
    },
    include: { variants: true },
  });
  const stockCategory = await db.ingredientCategory.upsert({ where: { name: "Pet Shop" }, update: {}, create: { name: "Pet Shop" } });
  const item = await db.ingredient.create({
    data: { name: `${PRODUCT} — Única`, categoryId: stockCategory.id, kind: "ATOMICO", baseUnit: "PIEZA", purchaseUnit: "PIEZA" },
  });
  await db.productVariant.update({ where: { id: product.variants[0].id }, data: { stockItemId: item.id } });
  await db.inventoryStock.create({ data: { ingredientId: item.id, stockLocationId: LOCATION, quantity: 3 } });

  // El año sale de ayer, no de hoy: el 1 de enero son distintos.
  const yesterday = addDaysToKey(today, -1);
  const lastYearDay = `${Number(yesterday.slice(0, 4)) - 1}${yesterday.slice(4)}`;
  const at = new Date(zonedStartOfDay(lastYearDay).getTime() + 12 * 3600 * 1000);
  const employee = await db.employee.findFirstOrThrow({ where: { isActive: true } });
  const shift = await db.shift.create({
    data: { branchId: BRANCH, type: "MATUTINO", status: "CERRADO", cashierId: employee.id, openedAt: at, closedAt: at },
  });
  await db.sale.create({
    data: {
      branchId: BRANCH,
      shiftId: shift.id,
      employeeId: employee.id,
      subtotal: 4000,
      total: 4000,
      createdAt: at,
      items: { create: { productVariantId: product.variants[0].id, quantity: 400, unitPrice: 10, lineTotal: 4000 } },
      payments: { create: { method: "EFECTIVO", amount: 4000 } },
    },
  });
});

test.afterAll(async () => {
  await db.season.deleteMany({ where: { name: { in: [EN_CURSO, NUEVA] } } });
  await db.product.updateMany({ where: { name: PRODUCT }, data: { isActive: false } });
});

test("temporada en curso: aviso en el Resumen, año pasado y qué surtir", async ({ page }) => {
  await loginAdmin(page);
  await page.goto("/administracion");
  await expect(page.getByTestId("temporadas-resumen")).toContainText(`${EN_CURSO} termina en 3 días`);
  await page.getByRole("link", { name: "Preparar temporada" }).click();
  await expect(page.getByRole("heading", { name: "Temporadas", exact: true })).toBeVisible();

  const card = page.getByRole("list", { name: "Temporadas" }).getByRole("listitem").filter({ hasText: EN_CURSO });
  await expect(card).toContainText("En curso · quedan 4 días");
  await expect(card).toContainText("Mochilas y loncheras.");
  await expect(card.getByTestId("season-last-year")).toContainText("El año pasado");
  await expect(card.getByTestId("season-last-year")).not.toContainText("sin ventas registradas");
  await expect(card.getByTestId("season-so-far")).toContainText("Este año van");
  const row = card.getByRole("table", { name: `Lo más vendido en ${EN_CURSO}` }).getByRole("row").filter({ hasText: PRODUCT });
  await expect(row).toContainText("400");
  await expect(row).toContainText("3");
  await expect(card).toContainText("menos piezas de las que se vendieron el año pasado");
});

test("crea, edita y borra una temporada", async ({ page }) => {
  await loginAdmin(page);
  await page.goto("/promociones");
  await page.getByRole("link", { name: "Temporadas" }).click();
  await page.getByRole("button", { name: "Nueva temporada" }).click();
  const dialog = page.getByRole("dialog", { name: "Nueva temporada" });
  await dialog.getByLabel("Nombre").fill(NUEVA);

  // 31 de abril no existe.
  await dialog.getByLabel("Empieza").fill("31");
  await dialog.getByLabel("Mes de inicio").selectOption("4");
  await dialog.getByRole("button", { name: "Guardar temporada" }).click();
  await expect(dialog.getByText("Revisa la fecha de inicio.")).toBeVisible();

  // Empieza en 10 días y dura 5; avisa 21 días antes: ya está próxima.
  const start = md(addDaysToKey(today, 10));
  const end = md(addDaysToKey(today, 15));
  await dialog.getByLabel("Empieza").fill(String(start.day));
  await dialog.getByLabel("Mes de inicio").selectOption(String(start.month));
  await dialog.getByLabel("Termina").fill(String(end.day));
  await dialog.getByLabel("Mes de fin").selectOption(String(end.month));
  await dialog.getByLabel("Avisar días antes").fill("21");
  await dialog.getByLabel("Qué preparar").fill("Uniformes y bebidas frías.");
  await dialog.getByRole("button", { name: "Guardar temporada" }).click();
  await expect(page.getByText("Temporada guardada.")).toBeVisible();

  const card = page.getByRole("list", { name: "Temporadas" }).getByRole("listitem").filter({ hasText: NUEVA });
  await expect(card).toContainText("Empieza en 10 días");
  await expect(card).toContainText(`${start.day} ${MONTH_NAMES[start.month - 1].slice(0, 3)}`);
  await page.goto("/administracion");
  await expect(page.getByTestId("temporadas-resumen")).toContainText(`${NUEVA} empieza en 10 días`);

  // Con aviso de 5 días ya no sale en el Resumen.
  await page.goto("/promociones/temporadas");
  await card.getByRole("button", { name: `Editar ${NUEVA}` }).click();
  await page.getByRole("dialog", { name: "Editar temporada" }).getByLabel("Avisar días antes").fill("5");
  await page.getByRole("dialog", { name: "Editar temporada" }).getByRole("button", { name: "Guardar temporada" }).click();
  await expect(card).toContainText("aviso 5 días antes");
  await page.goto("/administracion");
  await expect(page.getByText(NUEVA)).toHaveCount(0);

  await page.goto("/promociones/temporadas");
  await card.getByRole("button", { name: `Borrar ${NUEVA}` }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Borrar" }).click();
  await expect(page.getByText(`${NUEVA} se mandó a la papelera.`)).toBeVisible();
  expect(await db.season.count({ where: { name: NUEVA } })).toBe(0);
});
