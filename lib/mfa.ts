import "server-only";
import { prisma } from "./prisma";
import { hashSecret, verifySecret } from "./password";
import { openSecret } from "./secret-box";
import { normalizeRecoveryCode, verifyTotp } from "./totp";

// Segundo paso del login de Administración. Regresa qué funcionó o null.
// - Código de la app: no se acepta un paso ya usado (totpLastStep), así un
//   código visto por encima del hombro no sirve otra vez.
// - Código de respaldo: de un solo uso.
export async function checkSecondFactor(employeeId: string, code: string): Promise<"app" | "respaldo" | null> {
  const employee = await prisma.employee.findUnique({
    where: { id: employeeId },
    select: { isActive: true, totpSecret: true, totpEnabledAt: true, totpLastStep: true },
  });
  if (!employee?.isActive || !employee.totpEnabledAt) return null;

  const clean = code.replace(/\s/g, "");
  if (/^\d{6}$/.test(clean)) {
    const secret = openSecret(employee.totpSecret);
    if (!secret) return null;
    const step = verifyTotp(secret, clean);
    if (step === null) return null;
    // Condicional: dos envíos del mismo código a la vez no pasan los dos.
    const { count } = await prisma.employee.updateMany({
      where: { id: employeeId, OR: [{ totpLastStep: null }, { totpLastStep: { lt: step } }] },
      data: { totpLastStep: step },
    });
    return count === 1 ? "app" : null;
  }

  const recovery = normalizeRecoveryCode(clean);
  if (!recovery) return null;
  const codes = await prisma.recoveryCode.findMany({ where: { employeeId, usedAt: null } });
  for (const row of codes) {
    if (await verifySecret(recovery, row.codeHash)) {
      const { count } = await prisma.recoveryCode.updateMany({
        where: { id: row.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      return count === 1 ? "respaldo" : null;
    }
  }
  return null;
}

// Verifica un código de la app contra la clave activa o la pendiente (al
// activar), sin aceptar pasos ya usados. Regresa el paso o null.
export async function checkAppCode(employeeId: string, code: string, which: "activa" | "pendiente") {
  const employee = await prisma.employee.findUnique({
    where: { id: employeeId },
    select: { totpSecret: true, totpPendingSecret: true, totpLastStep: true },
  });
  const secret = openSecret(which === "activa" ? employee?.totpSecret : employee?.totpPendingSecret);
  if (!secret) return null;
  const step = verifyTotp(secret, code);
  if (step === null || (employee?.totpLastStep !== null && employee?.totpLastStep !== undefined && step <= employee.totpLastStep)) {
    return null;
  }
  return step;
}

export async function hashRecoveryCodes(codes: string[]) {
  return Promise.all(codes.map((code) => hashSecret(code)));
}

export async function remainingRecoveryCodes(employeeId: string) {
  return prisma.recoveryCode.count({ where: { employeeId, usedAt: null } });
}
