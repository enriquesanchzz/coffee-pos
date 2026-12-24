import { expect, test } from "@playwright/test";
import { db, loginAdmin } from "./helpers";

// Registro de errores del sistema (lib/error-log.ts).
const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const TEST_MESSAGE = "Prueba del registro de errores";

test.describe.configure({ mode: "serial" });

test("probar el registro: el error pasa por el camino real, se cuenta, se resuelve y se reabre", async ({ page }) => {
  await db.systemError.deleteMany({ where: { message: { contains: TEST_MESSAGE } } });
  await loginAdmin(page);
  await page.goto("/administracion/errores");

  await page.getByRole("button", { name: "Probar el registro" }).click();
  await expect(page.getByText(/Se provocó un error de prueba/)).toBeVisible();
  await expect.poll(async () => (await db.systemError.findFirst({ where: { message: { contains: TEST_MESSAGE } } }))?.count ?? 0).toBe(1);
  const row = await db.systemError.findFirstOrThrow({ where: { message: { contains: TEST_MESSAGE } } });
  expect(row.source).toBe("ACCION");
  expect(row.context).toBe("[acción] en /administracion/errores");
  expect(row.message).toContain("TypeError");
  expect(row.stack).toBeTruthy();

  await page.reload();
  const item = page.getByTestId("system-error").filter({ hasText: TEST_MESSAGE });
  await expect(item).toContainText("Acción");
  await expect(item).toContainText("1 vez");

  // Otra vez: mismo renglón, dos veces.
  await page.getByRole("button", { name: "Probar el registro" }).click();
  await expect.poll(async () => (await db.systemError.findUniqueOrThrow({ where: { id: row.id } })).count).toBe(2);
  await page.reload();
  await expect(item).toContainText("2 veces");

  // Aviso en el Resumen.
  await page.goto("/administracion");
  await expect(page.getByTestId("errores-resumen")).toContainText("sin revisar en las últimas 24 horas");

  await page.goto("/administracion/errores");
  await item.getByRole("button", { name: /Marcar como resuelto/ }).click();
  await expect(page.getByText("Error marcado como resuelto.")).toBeVisible();
  await expect(item).toHaveCount(0);
  expect((await db.systemError.findUniqueOrThrow({ where: { id: row.id } })).resolvedAt).not.toBeNull();
  expect(await db.auditLog.count({ where: { action: "errores.resolver", createdAt: { gte: row.firstSeenAt } } })).toBeGreaterThan(0);

  await page.getByRole("link", { name: /^Resueltos/ }).click();
  await expect(item).toContainText("Resuelto");

  // Si vuelve a pasar, regresa a pendientes.
  await page.getByRole("button", { name: "Probar el registro" }).click();
  await expect.poll(async () => (await db.systemError.findUniqueOrThrow({ where: { id: row.id } })).resolvedAt).toBeNull();
  expect((await db.systemError.findUniqueOrThrow({ where: { id: row.id } })).count).toBe(3);
});

test("filtros, marcar todos y borrar resueltos", async ({ page }) => {
  const now = new Date();
  await db.systemError.createMany({
    data: [
      { fingerprint: `e2e-${STAMP}-1`, source: "TAREA", context: "[whatsapp] pedido", message: `Tiempo agotado ${STAMP}`, count: 4, firstSeenAt: now, lastSeenAt: now },
      { fingerprint: `e2e-${STAMP}-2`, source: "PAGINA", context: "/ventas/[id]", message: `Fallo de página ${STAMP}`, path: "/ventas/abc", firstSeenAt: now, lastSeenAt: now },
      { fingerprint: `e2e-${STAMP}-3`, source: "SERVIDOR", message: `Viejo ${STAMP}`, firstSeenAt: new Date(now.getTime() - 100 * 86400000), lastSeenAt: new Date(now.getTime() - 91 * 86400000) },
    ],
  });

  await loginAdmin(page);
  await page.goto("/administracion/errores?origen=TAREA");
  await expect(page.getByTestId("system-error").filter({ hasText: `Tiempo agotado ${STAMP}` })).toContainText("4 veces");
  await expect(page.getByText(`Fallo de página ${STAMP}`)).toHaveCount(0);
  // Lo de más de 90 días se borra solo.
  expect(await db.systemError.count({ where: { fingerprint: `e2e-${STAMP}-3` } })).toBe(0);

  await page.getByRole("link", { name: "Cualquier origen" }).click();
  const page2 = page.getByTestId("system-error").filter({ hasText: `Fallo de página ${STAMP}` });
  await expect(page2).toContainText("en /ventas/abc");
  await page.getByRole("button", { name: "Marcar todos como resueltos" }).click();
  await expect(page.getByText(/errores marcados como resueltos/)).toBeVisible();
  await expect(page.getByText("No hay errores pendientes. Todo bien.")).toBeVisible();

  await page.getByRole("link", { name: /^Resueltos/ }).click();
  await page.getByRole("button", { name: "Borrar resueltos" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Borrar" }).click();
  await expect(page.getByText(/Se borraron \d+ error/)).toBeVisible();
  expect(await db.systemError.count({ where: { fingerprint: { startsWith: `e2e-${STAMP}` } } })).toBe(0);
});
