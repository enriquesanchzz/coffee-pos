"use server";

import { revalidatePath } from "next/cache";
import QRCode from "qrcode";
import { safeAction } from "@/lib/safe-action";
import { prisma } from "@/lib/prisma";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { getAdminSessionId, requirePasswordSession, revokeAdminSessions, SessionExpiredError } from "@/lib/session";
import { requireAdminRole } from "@/lib/permissions";
import { recordAudit } from "@/lib/audit";
import { sealSecret } from "@/lib/secret-box";
import { checkAppCode, checkSecondFactor, hashRecoveryCodes } from "@/lib/mfa";
import { generateRecoveryCodes, generateTotpSecret, otpauthUrl } from "@/lib/totp";
import { getBusinessSettings } from "@/lib/settings";

// Mi cuenta (Administración): verificación en dos pasos y sesiones abiertas.
// Siempre sobre el empleado de la sesión; `allowMfaSetup` deja usarla aunque
// Configuración → Seguridad exija la verificación y aún no esté activa.
async function requireSelf() {
  const actor = await requirePasswordSession({ allowMfaSetup: true });
  if (!actor) {
    throw new SessionExpiredError("Necesitas iniciar sesión de Administración para hacer esto.", "/administracion/login?error=sesion");
  }
  return actor;
}

function revalidate() {
  revalidatePath("/administracion/mi-cuenta");
}

// Paso 1 de activar: clave nueva (pendiente) y su QR.
export const startTotpEnrollment = safeAction(async function startTotpEnrollment() {
  const actor = await requireSelf();
  if (actor.totpEnabledAt) throw new Error("La verificación en dos pasos ya está activa.");
  const secret = generateTotpSecret();
  await prisma.employee.update({ where: { id: actor.id }, data: { totpPendingSecret: sealSecret(secret) } });
  const { businessName } = await getBusinessSettings();
  const url = otpauthUrl(secret, actor.email ?? actor.name, businessName || "Coffee POS");
  return { secret, qrDataUrl: await QRCode.toDataURL(url, { margin: 1, width: 220 }) };
});

// Paso 2: el código de la app confirma que quedó bien guardada. Regresa los
// códigos de respaldo (se muestran una sola vez).
export const confirmTotpEnrollment = safeAction(async function confirmTotpEnrollment(input: { code: string }) {
  const actor = await requireSelf();
  if (actor.totpEnabledAt) throw new Error("La verificación en dos pasos ya está activa.");
  const step = await checkAppCode(actor.id, String(input.code ?? ""), "pendiente");
  if (step === null) throw new Error("El código no coincide. Revisa que la hora del teléfono sea automática y escribe el código actual.");

  const codes = generateRecoveryCodes();
  const hashes = await hashRecoveryCodes(codes);
  const adminSessionId = await getAdminSessionId();
  await prisma.$transaction(async (tx) => {
    const pending = await tx.employee.findUniqueOrThrow({ where: { id: actor.id }, select: { totpPendingSecret: true } });
    await tx.employee.update({
      where: { id: actor.id },
      data: { totpSecret: pending.totpPendingSecret, totpPendingSecret: null, totpEnabledAt: new Date(), totpLastStep: step },
    });
    await tx.recoveryCode.deleteMany({ where: { employeeId: actor.id } });
    await tx.recoveryCode.createMany({ data: hashes.map((codeHash) => ({ employeeId: actor.id, codeHash })) });
    // Esta sesión ya cuenta como verificada.
    if (adminSessionId) await tx.adminSession.updateMany({ where: { id: adminSessionId }, data: { mfa: true } });
    await recordAudit(
      { action: "sesion.mfa", actorId: actor.id, summary: `${actor.name} activó la verificación en dos pasos`, entityType: "Employee", entityId: actor.id },
      tx
    );
  });
  revalidate();
  return { recoveryCodes: codes };
});

// Desactivar o generar códigos nuevos pide un código vigente (de la app o
// de respaldo): una sesión abierta y olvidada no basta.
async function requireCurrentCode(employeeId: string, code: string) {
  if (!(await checkSecondFactor(employeeId, String(code ?? "")))) {
    throw new Error("Código incorrecto o ya usado.");
  }
}

export const disableTotp = safeAction(async function disableTotp(input: { code: string }) {
  const actor = await requireSelf();
  if (!actor.totpEnabledAt) return;
  const branch = await prisma.branch.findUnique({ where: { id: DEFAULT_BRANCH_ID }, select: { requireAdminMfa: true } });
  if (branch?.requireAdminMfa) {
    throw new Error("Configuración → Seguridad exige la verificación en dos pasos: no se puede desactivar.");
  }
  await requireCurrentCode(actor.id, input.code);
  await prisma.$transaction(async (tx) => {
    await tx.employee.update({
      where: { id: actor.id },
      data: { totpSecret: null, totpPendingSecret: null, totpEnabledAt: null, totpLastStep: null },
    });
    await tx.recoveryCode.deleteMany({ where: { employeeId: actor.id } });
    await recordAudit(
      { action: "sesion.mfa", actorId: actor.id, summary: `${actor.name} desactivó la verificación en dos pasos`, entityType: "Employee", entityId: actor.id },
      tx
    );
  });
  revalidate();
});

export const regenerateRecoveryCodes = safeAction(async function regenerateRecoveryCodes(input: { code: string }) {
  const actor = await requireSelf();
  if (!actor.totpEnabledAt) throw new Error("Activa primero la verificación en dos pasos.");
  await requireCurrentCode(actor.id, input.code);
  const codes = generateRecoveryCodes();
  const hashes = await hashRecoveryCodes(codes);
  await prisma.$transaction(async (tx) => {
    await tx.recoveryCode.deleteMany({ where: { employeeId: actor.id } });
    await tx.recoveryCode.createMany({ data: hashes.map((codeHash) => ({ employeeId: actor.id, codeHash })) });
    await recordAudit(
      { action: "sesion.mfa", actorId: actor.id, summary: `${actor.name} generó códigos de respaldo nuevos`, entityType: "Employee", entityId: actor.id },
      tx
    );
  });
  revalidate();
  return { recoveryCodes: codes };
});

// Cerrar una sesión propia (otro equipo) o todas menos esta.
export const revokeMySession = safeAction(async function revokeMySession(input: { sessionId: string }) {
  const actor = await requireSelf();
  const current = await getAdminSessionId();
  if (input.sessionId === current) throw new Error("Para cerrar esta sesión usa Salir.");
  const { count } = await prisma.adminSession.updateMany({
    where: { id: input.sessionId, employeeId: actor.id, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  if (count === 0) throw new Error("Esa sesión ya estaba cerrada.");
  await recordAudit({ action: "sesion.cerrar", actorId: actor.id, summary: `${actor.name} cerró una de sus sesiones`, entityType: "Employee", entityId: actor.id });
  revalidate();
});

export const revokeMyOtherSessions = safeAction(async function revokeMyOtherSessions() {
  const actor = await requireSelf();
  const count = await revokeAdminSessions(actor.id, await getAdminSessionId());
  if (count > 0) {
    await recordAudit({
      action: "sesion.cerrar",
      actorId: actor.id,
      summary: `${actor.name} cerró ${count === 1 ? "su otra sesión" : `sus otras ${count} sesiones`}`,
      entityType: "Employee",
      entityId: actor.id,
    });
  }
  revalidate();
  return { count };
});

// Otro administrador: quitar la verificación (teléfono perdido) y cerrar
// todas las sesiones de un empleado.
export const resetEmployeeMfa = safeAction(async function resetEmployeeMfa(input: { employeeId: string; targetId: string }) {
  await requireAdminRole(input.employeeId, DEFAULT_BRANCH_ID);
  if (input.employeeId === input.targetId) throw new Error("Para tu propia cuenta usa Mi cuenta.");
  const target = await prisma.employee.findUnique({ where: { id: input.targetId }, select: { name: true } });
  if (!target) throw new Error("El empleado no existe.");
  await prisma.$transaction(async (tx) => {
    await tx.employee.update({
      where: { id: input.targetId },
      data: { totpSecret: null, totpPendingSecret: null, totpEnabledAt: null, totpLastStep: null },
    });
    await tx.recoveryCode.deleteMany({ where: { employeeId: input.targetId } });
    await tx.adminSession.updateMany({ where: { employeeId: input.targetId, revokedAt: null }, data: { revokedAt: new Date() } });
    await recordAudit(
      {
        action: "sesion.mfa",
        actorId: input.employeeId,
        summary: `Quitó la verificación en dos pasos de ${target.name} y cerró sus sesiones`,
        entityType: "Employee",
        entityId: input.targetId,
      },
      tx
    );
  });
  revalidatePath(`/empleados/${input.targetId}`);
});

export const revokeEmployeeSessions = safeAction(async function revokeEmployeeSessions(input: { employeeId: string; targetId: string }) {
  await requireAdminRole(input.employeeId, DEFAULT_BRANCH_ID);
  if (input.employeeId === input.targetId) throw new Error("Para tu propia cuenta usa Mi cuenta.");
  const target = await prisma.employee.findUnique({ where: { id: input.targetId }, select: { name: true } });
  if (!target) throw new Error("El empleado no existe.");
  const count = await revokeAdminSessions(input.targetId);
  await recordAudit({
    action: "sesion.cerrar",
    actorId: input.employeeId,
    summary: `Cerró ${count} ${count === 1 ? "sesión" : "sesiones"} de Administración de ${target.name}`,
    entityType: "Employee",
    entityId: input.targetId,
  });
  revalidatePath(`/empleados/${input.targetId}`);
  return { count };
});
