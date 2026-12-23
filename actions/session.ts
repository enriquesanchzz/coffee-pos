"use server";

import { redirect } from "next/navigation";
import {
  clearSession,
  findEmployeeByEmailPassword,
  findEmployeeForLogin,
  resolveRoleName,
  setSessionEmployee,
} from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { TooManyAttemptsError } from "@/lib/rate-limit";
import { safeNextPath } from "@/lib/admin-page";
import { recordAudit } from "@/lib/audit";

// findEmployeeBy* lanzan TooManyAttemptsError al pasar el límite de
// intentos (lib/rate-limit.ts) — aquí se traduce a un ?error= del login.
async function lookup<T>(fn: () => Promise<T>): Promise<T | "bloqueado"> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof TooManyAttemptsError) return "bloqueado";
    throw err;
  }
}

export async function loginWithPin(formData: FormData) {
  const pin = String(formData.get("pin") ?? "").trim();
  // Pantalla "¿Quién atiende esta venta?" (PIN por venta): los errores se
  // quedan en ese modo.
  const venta = formData.get("venta") === "1" ? "&venta=1" : "";
  // Vacío no cuenta como intento fallido (QA-029).
  if (!pin) redirect(`/?error=vacio${venta}`);
  const employee = await lookup(() => findEmployeeForLogin(pin));

  if (employee === "bloqueado") {
    await recordAudit({ action: "sesion.bloqueada", actorId: null, summary: "PIN: demasiados intentos fallidos" });
    redirect(`/?error=bloqueado${venta}`);
  }
  if (!employee) {
    redirect(`/?error=pin${venta}`);
  }

  await setSessionEmployee(employee.id, "pin");
  redirect("/pos");
}

// PIN por venta desde el popup del POS ("¿Quién atiende esta venta?"): igual
// que loginWithPin pero sin redirigir — un PIN equivocado se queda en el
// popup en vez de llevar a la pantalla completa de login. Mismo límite de
// intentos (findEmployeeForLogin).
export async function identifyForSale(
  pin: string
): Promise<{ ok: true; name: string } | { ok: false; error: "vacio" | "pin" | "bloqueado" }> {
  const value = String(pin ?? "").trim().slice(0, 40);
  if (!value) return { ok: false, error: "vacio" };
  const employee = await lookup(() => findEmployeeForLogin(value));
  if (employee === "bloqueado") return { ok: false, error: "bloqueado" };
  if (!employee) return { ok: false, error: "pin" };
  await setSessionEmployee(employee.id, "pin");
  return { ok: true, name: employee.name };
}

// Login "fuerte" (email + password), exigido para entrar a Administración —
// ver nota en lib/session.ts sobre el modelo híbrido de login.
export async function loginAdmin(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  // Página de Administración que se quería abrir (lib/admin-page.ts); se
  // conserva en los errores para no perderla al reintentar.
  const next = safeNextPath(String(formData.get("next") ?? ""));
  const keepNext = next ? `&next=${encodeURIComponent(next)}` : "";
  const employee =
    email && password ? await lookup(() => findEmployeeByEmailPassword(email, password)) : null;

  // El email tecleado se guarda (sin la contraseña) para saber qué cuenta
  // intentaron usar.
  const tried = email.slice(0, 120);
  if (employee === "bloqueado") {
    await recordAudit({
      action: "sesion.bloqueada",
      actorId: null,
      summary: `Administración: demasiados intentos fallidos (${tried || "sin email"})`,
    });
    redirect(`/administracion/login?error=bloqueado${keepNext}`);
  }
  if (!employee) {
    await recordAudit({
      action: "sesion.admin_fallido",
      actorId: null,
      summary: `Email o contraseña incorrectos (${tried || "sin email"})`,
    });
    redirect(`/administracion/login?error=credenciales${keepNext}`);
  }

  // Administración es exclusiva del rol ADMINISTRADOR (ver resolveRoleName).
  // Sin este chequeo, un GERENTE con password entraba y la página lo
  // regresaba a /pos sin ninguna explicación.
  const withRole = await prisma.employee.findUnique({
    where: { id: employee.id },
    include: { branches: { include: { role: { include: { permissions: true } } } } },
  });
  if (!withRole || resolveRoleName(withRole, DEFAULT_BRANCH_ID) !== "ADMINISTRADOR") {
    await recordAudit({
      action: "sesion.admin_fallido",
      actorId: employee.id,
      summary: `${employee.name} intentó entrar a Administración sin ser administrador`,
    });
    redirect(`/administracion/login?error=rol${keepNext}`);
  }

  await setSessionEmployee(employee.id, "password");
  await recordAudit({ action: "sesion.admin", actorId: employee.id, summary: `${employee.name} entró a Administración` });
  redirect(next ?? "/administracion");
}

export async function logoutAction() {
  await clearSession();
  redirect("/");
}
