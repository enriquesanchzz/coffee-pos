import { expect, test } from "@playwright/test";
import { db, loginAdmin, loginPin, PIN } from "./helpers";
import { zonedDateKey } from "../lib/time";
import { weekStartKey } from "../lib/checklists-shared";

// Checklists del negocio: un cajero marca en /checklists (queda quién y a
// qué hora, por periodo), y el administrador edita las listas en
// Configuración → Checklists, ve el historial y las apaga.
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const DAILY = `Apertura prueba ${STAMP}`;
const WEEKLY = `Semanal prueba ${STAMP}`;
const NEW_LIST = `Inventario de vasos ${STAMP}`;
let dailyId = "";
let weeklyId = "";

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const daily = await db.checklist.create({
    data: {
      name: DAILY,
      frequency: "DIARIA",
      sortOrder: -10,
      items: { create: ["Prender luces", "Contar fondo", "Limpiar barra"].map((label, sortOrder) => ({ label, sortOrder })) },
    },
  });
  const weekly = await db.checklist.create({
    data: { name: WEEKLY, frequency: "SEMANAL", sortOrder: -9, items: { create: [{ label: "Revisar caducidades", sortOrder: 0 }] } },
  });
  dailyId = daily.id;
  weeklyId = weekly.id;
});

test.afterAll(async () => {
  await db.checklist.updateMany({ where: { name: { contains: STAMP } }, data: { isActive: false } });
});

async function savedChecks() {
  const checks = await db.checklistCheck.findMany({
    where: { item: { checklistId: { in: [dailyId, weeklyId] } } },
    include: { item: true, employee: true },
  });
  return checks.map((c) => [c.item.label, c.periodKey, c.employee.name]).sort();
}

test("el cajero marca los puntos; quedan su nombre, la hora y el periodo", async ({ page }) => {
  await loginPin(page, PIN.luis);
  await page.getByRole("navigation").getByRole("link", { name: "Checklists" }).first().click();
  await expect(page.getByRole("heading", { name: "Checklists", level: 1 })).toBeVisible();
  // Luis no es administrador: no ve el editor.
  await expect(page.getByRole("link", { name: "Editar listas" })).toHaveCount(0);

  const card = page.getByTestId(`checklist-${dailyId}`);
  await expect(card).toContainText(/Hoy, /);
  await expect(card.getByTestId("checklist-avance")).toHaveText("0 de 3");
  await card.getByLabel("Prender luces").check();
  await expect(card.getByTestId("checklist-avance")).toHaveText("1 de 3");
  await expect(card.getByText(/^Luis · /)).toBeVisible();
  await card.getByLabel("Contar fondo").check();
  await expect(card.getByTestId("checklist-avance")).toHaveText("2 de 3");
  await card.getByLabel("Contar fondo").uncheck();
  await expect(card.getByTestId("checklist-avance")).toHaveText("1 de 3");
  // La pantalla marca antes de que el servidor guarde: se espera a la base.
  await expect.poll(savedChecks).toEqual([["Prender luces", zonedDateKey(new Date()), "Luis"]]);
  // Sigue así después de recargar (se guardó en el servidor).
  await page.reload();
  await expect(card.getByLabel("Prender luces")).toBeChecked();
  await expect(card.getByLabel("Contar fondo")).not.toBeChecked();

  const weeklyCard = page.getByTestId(`checklist-${weeklyId}`);
  await expect(weeklyCard).toContainText("Esta semana");
  await weeklyCard.getByLabel("Revisar caducidades").check();
  await expect(weeklyCard.getByTestId("checklist-avance")).toHaveText("Completa");

  const today = zonedDateKey(new Date());
  await expect.poll(savedChecks).toEqual(
    [
      ["Prender luces", today, "Luis"],
      ["Revisar caducidades", weekStartKey(today), "Luis"],
    ].sort()
  );
});

test("el administrador edita la lista, ve el historial y apaga una lista", async ({ page }) => {
  await loginAdmin(page);
  // Avance en el Resumen.
  await expect(page.getByTestId("checklists-resumen")).toContainText(`${DAILY} 1 de 3`);
  // La que ya está completa no es un pendiente.
  await expect(page.getByTestId("checklists-resumen")).not.toContainText(WEEKLY);

  await page.goto("/configuracion/checklists");
  const card = page.getByTestId(`checklist-admin-${dailyId}`);
  await expect(card.getByRole("table", { name: `Historial de ${DAILY}` }).getByRole("row").nth(1)).toContainText("1 de 3");
  await expect(card.getByRole("table", { name: `Historial de ${DAILY}` }).getByRole("row").nth(1)).toContainText("Luis");

  // Quitar "Contar fondo" y agregar uno nuevo; "Prender luces" conserva su marca.
  await card.getByRole("button", { name: "Editar" }).click();
  await card.getByLabel("Puntos (uno por renglón)").fill("Prender luces\nLimpiar barra\nRevisar terminal");
  await card.getByRole("button", { name: "Guardar" }).click();
  await expect(card.getByRole("listitem")).toHaveText(["Prender luces", "Limpiar barra", "Revisar terminal"]);
  await expect(card.getByRole("table", { name: `Historial de ${DAILY}` }).getByRole("row").nth(1)).toContainText("1 de 3");
  const items = await db.checklistItem.findMany({ where: { checklistId: dailyId }, orderBy: { createdAt: "asc" } });
  expect(items.map((i) => [i.label, i.isActive])).toEqual([
    ["Prender luces", true],
    ["Contar fondo", false],
    ["Limpiar barra", true],
    ["Revisar terminal", true],
  ]);

  // Nueva lista: pide al menos un punto.
  await page.getByRole("button", { name: "Nueva lista" }).click();
  const form = page.getByRole("form", { name: "Nueva lista" });
  await form.getByLabel("Nombre").fill(NEW_LIST);
  await form.getByLabel("Se reinicia").selectOption("SEMANAL");
  await form.getByRole("button", { name: "Guardar" }).click();
  await expect(form.getByText("Agrega al menos un punto (uno por renglón).")).toBeVisible();
  await form.getByLabel("Puntos (uno por renglón)").fill("- Contar vasos chicos\n- Contar vasos grandes");
  await form.getByRole("button", { name: "Guardar" }).click();
  await expect(form).toHaveCount(0);
  await expect(page.getByRole("heading", { name: NEW_LIST })).toBeVisible();
  const created = await db.checklist.findFirstOrThrow({ where: { name: NEW_LIST }, include: { items: true } });
  expect([created.frequency, created.items.map((i) => i.label).sort()]).toEqual(["SEMANAL", ["Contar vasos chicos", "Contar vasos grandes"]]);

  // Apagarla la quita de Checklists.
  const newCard = page.getByTestId(`checklist-admin-${created.id}`);
  await newCard.getByRole("button", { name: "Apagar" }).click();
  await expect(newCard).toContainText("apagada");
  await page.goto("/checklists");
  await expect(page.getByTestId(`checklist-${dailyId}`)).toBeVisible();
  await expect(page.getByTestId(`checklist-${created.id}`)).toHaveCount(0);
});
