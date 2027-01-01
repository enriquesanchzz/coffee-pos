import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { db, loginAdmin, loginPin, PIN } from "./helpers";

// Bitácora de Administración (lib/audit.ts, /administracion/bitacora):
// entradas a Administración, cambios de configuración y de precios, y que
// nunca se guarde un PIN.
test.describe.configure({ mode: "serial" });

const STAMP = String(Date.now() % 100000000).padStart(8, "0");

async function latestAudit(action: string, since: Date) {
  return db.auditLog.findFirst({ where: { action, createdAt: { gte: since } }, orderBy: { createdAt: "desc" } });
}

test("entrar a Administración y un intento fallido quedan en la bitácora", async ({ page }) => {
  const since = new Date();
  await page.goto("/administracion/login");
  await page.fill("input[name=email]", `nadie-${STAMP}@ejemplo.com`);
  await page.fill("input[name=password]", "incorrecta123");
  await page.click("button[type=submit]");
  await page.waitForURL(/error=credenciales/);

  await loginAdmin(page);
  const failed = await latestAudit("sesion.admin_fallido", since);
  expect(failed?.summary).toContain(`nadie-${STAMP}@ejemplo.com`);
  expect(failed?.actorId).toBeNull();
  expect(JSON.stringify(failed)).not.toContain("incorrecta123");
  expect((await latestAudit("sesion.admin", since))?.actorId).toBeTruthy();

  await page.goto("/administracion/bitacora?categoria=sesion");
  await expect(page.getByTestId("bitacora").getByText(`nadie-${STAMP}@ejemplo.com`, { exact: false })).toBeVisible();
});

test("cambiar un precio guarda el antes y el después", async ({ page }) => {
  const variant = await db.productVariant.findFirstOrThrow({
    where: { product: { name: "Latte" }, name: "Chico", temperature: "CALIENTE" },
  });
  const original = variant.price;
  const since = new Date();
  try {
    await loginAdmin(page);
    await page.goto("/productos");
    await page.getByLabel("Buscar producto").fill("Latte");
    await page.getByText("Latte", { exact: true }).first().click();
    await page.getByLabel("Precio de Chico").first().fill("47.5");
    await page.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(page.getByText("Variante actualizada.")).toBeVisible();

    const entry = await latestAudit("catalogo.precio", since);
    expect(entry?.summary).toContain(`→ $47.5`);
    const cambios = (entry?.details as { cambios: Record<string, { precio?: { antes: number; despues: number } }> }).cambios;
    expect(Object.values(cambios)[0]?.precio).toEqual({ antes: original.toNumber(), despues: 47.5 });

    await page.goto("/administracion/bitacora?categoria=catalogo");
    const row = page.getByTestId("bitacora").getByRole("listitem").first();
    await expect(row).toContainText("Cambió precios");
    await expect(row).toContainText("→ $47.5");
  } finally {
    await db.productVariant.update({ where: { id: variant.id }, data: { price: original } });
  }
});

test("un cambio de configuración muestra qué campo cambió", async ({ page }) => {
  const branch = await db.branch.findFirstOrThrow();
  const since = new Date();
  try {
    await loginAdmin(page);
    await page.goto("/configuracion");
    await page.getByLabel("Teléfono (opcional)").fill("3312345678");
    await page.getByRole("button", { name: "Guardar", exact: true }).first().click();
    await expect(page.getByRole("status").filter({ hasText: /guardad/i }).first()).toBeVisible();

    const entry = await latestAudit("configuracion.cambiar", since);
    expect(entry?.entityId).toBe("Negocio");
    const cambios = (entry?.details as { cambios: Record<string, { antes: unknown; despues: unknown }> }).cambios;
    const phone = Object.values(cambios).find((c) => String(c.despues).replace(/\D/g, "") === "3312345678");
    expect(phone).toBeTruthy();

    await page.goto("/administracion/bitacora?categoria=configuracion");
    const row = page.getByTestId("bitacora").getByRole("listitem").first();
    await row.getByRole("button").click();
    const panel = page.getByRole("complementary", { name: "Detalle" });
    await expect(panel.getByRole("region", { name: "Qué cambió" })).toContainText("3312345678");
    await expect(panel.getByRole("region", { name: "Registro" })).toContainText("Ana");
  } finally {
    await db.branch.update({ where: { id: branch.id }, data: { phone: branch.phone } });
  }
});

test("cambiar el PIN de un empleado se registra sin el PIN", async ({ page }) => {
  const employee = await db.employee.create({
    data: { name: `Auditado ${STAMP}`, isActive: false },
  });
  const role = await db.role.findFirstOrThrow({ where: { name: "AUXILIAR" } });
  await db.employeeBranch.create({
    data: { employeeId: employee.id, branchId: (await db.branch.findFirstOrThrow()).id, roleId: role.id, isPrimary: true },
  });
  const pin = String(400000 + (Number(STAMP) % 99999)).slice(0, 6);
  const since = new Date();

  await loginAdmin(page);
  await page.goto(`/empleados/${employee.id}`);
  await page.fill("#pin", pin);
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect.poll(async () => (await latestAudit("empleados.editar", since))?.entityId).toBe(employee.id);

  const entry = await latestAudit("empleados.editar", since);
  expect(JSON.stringify(entry)).not.toContain(pin);
  expect((entry?.details as { cambios: Record<string, unknown> }).cambios.pin).toEqual({ antes: "(oculto)", despues: "(oculto)" });
});

test("los filtros se aplican al tocarlos, siguen en la dirección y Atrás cierra el detalle", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await loginAdmin(page);
  await page.goto("/administracion/bitacora");
  const filters = page.getByRole("group", { name: "Filtros" });
  await filters.getByRole("button", { name: "Accesos" }).click();
  await page.waitForURL(/categoria=sesion/);
  await expect(filters.getByRole("button", { name: "Accesos" })).toHaveAttribute("aria-pressed", "true");
  await page.getByLabel("Buscar en la bitácora").fill(`nadie-${STAMP}`);
  await page.waitForURL(/q=nadie/);
  await expect(page.getByTestId("bitacora-total")).toHaveText("1 movimiento");
  await expect(page.getByTestId("bitacora").getByRole("heading", { name: "Hoy" })).toBeVisible();

  await filters.getByRole("button", { name: /^Más filtros/ }).click();
  await page.getByLabel("Quién").selectOption({ label: "Ana" });
  await page.waitForURL(/empleado=/);
  await expect(page.getByTestId("bitacora-total")).toHaveText("Sin movimientos con estos filtros.");
  await page.reload();
  await expect(page.getByLabel("Quién")).not.toHaveValue("");
  await page.getByRole("button", { name: "Quitar filtros" }).click();
  await page.waitForURL((url) => url.search === "");
  await expect(page.getByLabel("Buscar en la bitácora")).toHaveValue("");

  await page.getByTestId("bitacora").getByRole("button").first().click();
  const panel = page.getByRole("complementary", { name: "Detalle" });
  await expect(panel).toBeVisible();
  await expect(page).toHaveURL(/entrada=/);
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations).toEqual([]);
  await page.goBack();
  await expect(panel).toBeHidden();
  await expect(page.getByTestId("bitacora")).toBeVisible();
  // Solo se consulta: no hay con qué editar ni borrar.
  await expect(page.locator("#contenido").getByRole("button", { name: /Borrar|Editar|Eliminar/ })).toHaveCount(0);
});

test("un barista no entra a la bitácora", async ({ page }) => {
  await loginPin(page, PIN.luis);
  await page.goto("/administracion/bitacora");
  await expect(page).not.toHaveURL(/\/administracion\/bitacora/);
});
