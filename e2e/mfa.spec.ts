import { randomBytes, scryptSync } from "crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { db, loginAdmin } from "./helpers";
import { totpCode, totpStep } from "../lib/totp";

// Verificación en dos pasos y sesiones de Administración (lib/session.ts,
// lib/mfa.ts, actions/account.ts, /administracion/mi-cuenta).
test.describe.configure({ mode: "serial" });

const STAMP = String(Date.now() % 100000000).padStart(8, "0");
const EMAIL = `mfa-${STAMP}@prueba.mx`;
const PASSWORD = "segura-1234";
let employeeId = "";
let secret = "";
let recoveryCodes: string[] = [];

// Mismo formato que lib/password.ts (no se importa: es server-only).
function hash(plain: string) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(plain, salt, 64).toString("hex")}`;
}

// Un código que el servidor todavía no haya visto: el paso siguiente al
// último usado (verifyTotp acepta ±1).
async function freshCode() {
  const { totpLastStep } = await db.employee.findUniqueOrThrow({ where: { id: employeeId }, select: { totpLastStep: true } });
  const now = totpStep();
  const step = totpLastStep !== null && totpLastStep >= now ? totpLastStep + 1 : now;
  if (step > now + 1) throw new Error("Sin código disponible en esta ventana");
  return totpCode(secret, step);
}

async function passwordStep(page: Page) {
  await page.goto("/administracion/login");
  await page.fill("input[name=email]", EMAIL);
  await page.fill("input[name=password]", PASSWORD);
  await page.click("button[type=submit]");
}

async function newPage(browser: Browser) {
  const context = await browser.newContext();
  return context.newPage();
}

test.beforeAll(async () => {
  const role = await db.role.findFirstOrThrow({ where: { name: "ADMINISTRADOR" } });
  const branch = await db.branch.findFirstOrThrow();
  const employee = await db.employee.create({
    data: {
      name: `Admin MFA ${STAMP}`,
      email: EMAIL,
      passwordHash: hash(PASSWORD),
      branches: { create: { branchId: branch.id, roleId: role.id } },
    },
  });
  employeeId = employee.id;
});

test.afterAll(async () => {
  await db.branch.updateMany({ data: { requireAdminMfa: false } });
  await db.employee.update({ where: { id: employeeId }, data: { isActive: false } });
});

test("activar la verificación en dos pasos con la app", async ({ page }) => {
  await passwordStep(page);
  await page.waitForURL("**/administracion");
  await page.goto("/administracion/mi-cuenta");
  await page.getByRole("button", { name: "Activar verificación en dos pasos" }).click();
  secret = (await page.getByTestId("totp-clave").innerText()).replace(/\s/g, "");
  expect(secret).toMatch(/^[A-Z2-7]{32}$/);
  await expect(page.getByAltText("Código QR para la app de autenticación")).toBeVisible();

  // Un código equivocado no la activa.
  await page.getByLabel("Código de la app").fill("000000");
  await page.getByRole("button", { name: "Confirmar y activar" }).click();
  await expect(page.getByText("El código no coincide")).toBeVisible();

  await page.getByLabel("Código de la app").fill(totpCode(secret, totpStep()));
  await page.getByRole("button", { name: "Confirmar y activar" }).click();
  const codes = page.getByTestId("codigos-respaldo");
  await expect(codes).toBeVisible();
  recoveryCodes = (await codes.locator("li").allInnerTexts()).map((c) => c.trim());
  expect(recoveryCodes).toHaveLength(8);

  const saved = await db.employee.findUniqueOrThrow({ where: { id: employeeId } });
  expect(saved.totpEnabledAt).not.toBeNull();
  // La clave se guarda cifrada, nunca en claro.
  expect(saved.totpSecret).toMatch(/^v1\./);
  expect(saved.totpSecret).not.toContain(secret);
  const stored = await db.recoveryCode.findMany({ where: { employeeId } });
  expect(stored).toHaveLength(8);
  expect(JSON.stringify(stored)).not.toContain(recoveryCodes[0]);

  await page.getByRole("button", { name: "Ya los guardé" }).click();
  await expect(page.getByText("Te quedan 8 códigos de respaldo", { exact: false })).toBeVisible();
});

test("entrar pide el código después del password; no se puede reusar", async ({ browser }) => {
  const page = await newPage(browser);
  await passwordStep(page);
  await page.waitForURL("**/administracion/login/verificar");
  // Sin el código todavía no hay acceso.
  await page.goto("/administracion");
  await page.waitForURL(/\/administracion\/login/);

  await passwordStep(page);
  await page.waitForURL("**/administracion/login/verificar");
  await page.fill("input[name=code]", "123456");
  await page.click("button[type=submit]");
  await page.waitForURL(/error=codigo/);
  await expect(page.getByText("Código incorrecto o ya usado", { exact: false })).toBeVisible();

  const code = await freshCode();
  await page.fill("input[name=code]", code);
  await page.click("button[type=submit]");
  await page.waitForURL("**/administracion");

  const login = await db.auditLog.findFirst({ where: { action: "sesion.admin", actorId: employeeId }, orderBy: { createdAt: "desc" } });
  expect(login?.summary).toContain("verificación en dos pasos");
  expect(await db.auditLog.count({ where: { action: "sesion.mfa_fallido", actorId: employeeId } })).toBeGreaterThan(0);

  // El mismo código otra vez no sirve.
  const other = await newPage(browser);
  await passwordStep(other);
  await other.waitForURL("**/administracion/login/verificar");
  await other.fill("input[name=code]", code);
  await other.click("button[type=submit]");
  await other.waitForURL(/error=codigo/);
  await other.context().close();
  await page.context().close();
});

test("un código de respaldo sirve una sola vez", async ({ browser }) => {
  const page = await newPage(browser);
  await passwordStep(page);
  await page.waitForURL("**/administracion/login/verificar");
  await page.fill("input[name=code]", recoveryCodes[0].toLowerCase());
  await page.click("button[type=submit]");
  await page.waitForURL("**/administracion");
  await page.context().close();

  const again = await newPage(browser);
  await passwordStep(again);
  await again.waitForURL("**/administracion/login/verificar");
  await again.fill("input[name=code]", recoveryCodes[0]);
  await again.click("button[type=submit]");
  await again.waitForURL(/error=codigo/);
  await again.context().close();
  expect(await db.recoveryCode.count({ where: { employeeId, usedAt: null } })).toBe(7);
});

test("cerrar las demás sesiones saca a los otros equipos", async ({ browser }) => {
  const other = await newPage(browser);
  await passwordStep(other);
  await other.waitForURL("**/administracion/login/verificar");
  await other.fill("input[name=code]", recoveryCodes[1]);
  await other.click("button[type=submit]");
  await other.waitForURL("**/administracion");

  const page = await newPage(browser);
  await passwordStep(page);
  await page.waitForURL("**/administracion/login/verificar");
  await page.fill("input[name=code]", recoveryCodes[2]);
  await page.click("button[type=submit]");
  await page.waitForURL("**/administracion");
  await page.goto("/administracion/mi-cuenta");
  const sessions = page.getByTestId("sesiones");
  await expect(sessions.getByText("Esta sesión")).toBeVisible();
  expect(await sessions.locator("li").count()).toBeGreaterThanOrEqual(2);

  await page.getByRole("button", { name: "Cerrar todas las demás" }).click();
  await expect(sessions.locator("li")).toHaveCount(1);

  await other.goto("/administracion/bitacora");
  await other.waitForURL(/\/administracion\/login/);
  expect(await db.adminSession.count({ where: { employeeId, revokedAt: null } })).toBe(1);
  await other.context().close();
  await page.context().close();
});

test("otro administrador quita la verificación y cierra sus sesiones", async ({ page }) => {
  await loginAdmin(page);
  await page.goto(`/empleados?empleado=${employeeId}`);
  await page.getByRole("button", { name: "Quitar verificación en dos pasos" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Quitar" }).click();
  await expect(page.getByText("Verificación quitada")).toBeVisible();

  const saved = await db.employee.findUniqueOrThrow({ where: { id: employeeId } });
  expect(saved.totpEnabledAt).toBeNull();
  expect(saved.totpSecret).toBeNull();
  expect(await db.recoveryCode.count({ where: { employeeId } })).toBe(0);
  expect(await db.adminSession.count({ where: { employeeId, revokedAt: null } })).toBe(0);
  const entry = await db.auditLog.findFirst({ where: { action: "sesion.mfa", entityId: employeeId }, orderBy: { createdAt: "desc" } });
  expect(entry?.summary).toContain("Quitó la verificación");
});

test("si Seguridad la exige, quien no la tiene solo entra a Mi cuenta", async ({ page }) => {
  try {
    await db.branch.updateMany({ data: { requireAdminMfa: true } });
    await passwordStep(page);
    await page.waitForURL(/\/administracion\/mi-cuenta\?activar=1/);
    await expect(page.getByText("exige verificación en dos pasos", { exact: false })).toBeVisible();
    await page.goto("/administracion/bitacora");
    await page.waitForURL(/\/administracion\/mi-cuenta\?activar=1/);
    await page.goto("/configuracion/seguridad");
    await page.waitForURL(/\/administracion\/mi-cuenta\?activar=1/);
  } finally {
    await db.branch.updateMany({ data: { requireAdminMfa: false } });
  }
});

test("no se puede exigir la verificación sin tenerla activada", async ({ page }) => {
  await loginAdmin(page);
  await page.goto("/configuracion/seguridad");
  await page.getByLabel("Exigir verificación en dos pasos a los administradores").check();
  await page.getByRole("button", { name: "Guardar" }).first().click();
  await expect(page.getByText("Activa primero tu propia verificación", { exact: false })).toBeVisible();
  expect((await db.branch.findFirstOrThrow()).requireAdminMfa).toBe(false);
});
