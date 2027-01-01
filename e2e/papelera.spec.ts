import { expect, test } from "@playwright/test";
import { db, loginAdmin } from "./helpers";
import { zonedDateKey } from "../lib/time";
import { dateKeyToDb } from "../lib/expense-shared";

// Papelera (lib/trash.ts): lo que se borra queda 30 días para recuperarlo.
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const BRANCH = "branch-principal";

test.describe.configure({ mode: "serial" });

test("un gasto quitado se restaura con sus mismos datos", async ({ page }) => {
  const admin = await db.employee.findFirstOrThrow({ where: { email: "ana@nomada.cafe" } });
  const description = `Garrafones ${STAMP}`;
  const expense = await db.expense.create({
    data: {
      branchId: BRANCH,
      date: dateKeyToDb(zonedDateKey(new Date())),
      category: "OPERACION",
      description,
      amount: 87.5,
      paymentMethod: "TARJETA",
      createdById: admin.id,
    },
  });

  await loginAdmin(page);
  await page.goto("/compras/gastos");
  await page.getByRole("button", { name: `Quitar ${description}` }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Quitar" }).click();
  await expect(page.getByText("Gasto quitado (queda 30 días en la papelera).")).toBeVisible();
  expect(await db.expense.findUnique({ where: { id: expense.id } })).toBeNull();

  await page.goto("/administracion/papelera");
  const row = page.getByTestId("trash-item").filter({ hasText: description });
  await expect(row).toContainText("Gasto");
  await expect(row).toContainText("$87.50");
  await expect(row).toContainText("Quedan 29 días");
  await row.getByRole("button", { name: "Restaurar" }).click();
  await expect(page.getByText(`${description} se restauró.`).first()).toBeVisible();
  await expect(row).toHaveCount(0);

  const back = await db.expense.findUniqueOrThrow({ where: { id: expense.id } });
  expect(back.amount.toNumber()).toBe(87.5);
  expect(back.description).toBe(description);
  expect(back.date.toISOString()).toBe(expense.date.toISOString());
  expect(await db.auditLog.count({ where: { action: "papelera.restaurar", summary: { contains: description } } })).toBe(1);
});

test("una mascota borrada vuelve a la ficha del cliente", async ({ page }) => {
  const customer = await db.customer.create({ data: { name: `Dueño Papelera${STAMP}`, pets: { create: { name: `Toby${STAMP}`, allergies: ["pollo"] } } }, include: { pets: true } });
  const pet = customer.pets[0];

  await loginAdmin(page);
  await page.goto(`/clientes/${customer.id}`);
  await page.getByRole("button", { name: `Eliminar a Toby${STAMP}` }).click();
  await page.getByRole("button", { name: "Sí, eliminar" }).click();
  await expect(page.getByText(`Toby${STAMP} se mandó a la papelera.`)).toBeVisible();
  expect(await db.pet.findUnique({ where: { id: pet.id } })).toBeNull();

  await page.goto("/administracion/papelera");
  await page.getByRole("button", { name: /^Mascota · / }).click();
  const row = page.getByTestId("trash-item").filter({ hasText: `Toby${STAMP}` });
  await expect(row).toContainText(`de Dueño Papelera${STAMP}`);
  await row.getByRole("button", { name: "Restaurar" }).click();
  // El aviso sigue después de actualizarse la lista, aunque quede vacía.
  await expect(row).toHaveCount(0);
  await page.getByRole("link", { name: "Ver", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/clientes/${customer.id}$`));
  await expect(page.getByText(`Toby${STAMP}`).first()).toBeVisible();
  expect((await db.pet.findUniqueOrThrow({ where: { id: pet.id } })).allergies).toEqual(["pollo"]);
});

test("lo vencido se borra solo al abrir la papelera", async ({ page }) => {
  const season = await db.season.create({ data: { name: `Vieja ${STAMP}`, startMonth: 1, startDay: 1, endMonth: 1, endDay: 31 } });
  await db.season.delete({ where: { id: season.id } });
  await db.trashItem.create({
    data: {
      kind: "TEMPORADA",
      entityId: season.id,
      label: season.name,
      data: JSON.parse(JSON.stringify(season)),
      deletedAt: new Date(Date.now() - 31 * 86400000),
      expiresAt: new Date(Date.now() - 86400000),
    },
  });
  await loginAdmin(page);
  await page.goto("/administracion/papelera");
  await expect(page.getByText(`Vieja ${STAMP}`)).toHaveCount(0);
  expect(await db.trashItem.count({ where: { entityId: season.id } })).toBe(0);
});
