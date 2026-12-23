"use server";

import { safeAction } from "@/lib/safe-action";
import { recordAudit } from "@/lib/audit";
import { diffFields } from "@/lib/audit-shared";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { hashSecret } from "@/lib/password";
import { getAdminSessionId, isPinTaken, requirePasswordSession, resolveRoleName, SessionExpiredError } from "@/lib/session";
import { normalizeEmail } from "@/lib/validation";
import { requirePermission } from "@/lib/permissions";
import { generateBadgeCode } from "@/lib/badge";
import { Prisma } from "@prisma/client";

const PIN_PATTERN = /^\d{4,6}$/;

async function assertEmailAvailable(email: string | null, excludeEmployeeId?: string) {
  if (!email) return;
  const existing = await prisma.employee.findFirst({
    where: {
      email: { equals: email, mode: "insensitive" },
      ...(excludeEmployeeId ? { id: { not: excludeEmployeeId } } : {}),
    },
  });
  if (existing) {
    throw new Error(`Ese email ya lo usa ${existing.name}.`);
  }
}

const PIN_TAKEN_MESSAGE = "Ese PIN ya lo usa otro empleado activo. Elige uno distinto.";

// Alta/edición de empleados solo desde una sesión de Administración
// (password, no PIN) — no reciben employeeId del cliente porque el actor se
// deriva siempre de la sesión del servidor, no hay forma de spoofearlo.
// Exclusivo de rol ADMINISTRADOR (no solo el permiso): ver "cambios de
// administración" en docs/CONTINUE.md — ocultar la página no basta si la
// Server Action detrás sigue aceptando el permiso granular de otro rol.
async function requireEmployeeManager(permission: "EMPLEADO_CREAR" | "EMPLEADO_MODIFICAR") {
  const actor = await requirePasswordSession();
  if (!actor) {
    throw new SessionExpiredError("Necesitas iniciar sesión de Administración para hacer esto.", "/administracion/login?error=sesion");
  }
  if (resolveRoleName(actor, DEFAULT_BRANCH_ID) !== "ADMINISTRADOR") {
    throw new Error("Esta acción es exclusiva del rol ADMINISTRADOR.");
  }
  await requirePermission(actor.id, DEFAULT_BRANCH_ID, permission);
  return actor;
}

export type CreateEmployeeInput = {
  name: string;
  email?: string;
  pin?: string;
  password?: string;
  roleId: string;
  isCashier: boolean;
};

export const createEmployee = safeAction(async function createEmployee(input: CreateEmployeeInput) {
  const actor = await requireEmployeeManager("EMPLEADO_CREAR");

  const name = input.name.trim();
  if (!name) {
    throw new Error("El nombre es obligatorio.");
  }
  const pin = input.pin?.trim();
  const password = input.password?.trim();
  if (!pin && !password) {
    throw new Error("Captura un PIN, un password, o ambos.");
  }
  if (pin && !PIN_PATTERN.test(pin)) {
    throw new Error("El PIN debe ser numérico (4 a 6 dígitos).");
  }
  if (password && password.length < 8) {
    throw new Error("El password debe tener al menos 8 caracteres.");
  }
  if (!input.roleId) {
    throw new Error("Elige un rol.");
  }
  const email = normalizeEmail(input.email);
  await assertEmailAvailable(email);
  if (pin && (await isPinTaken(pin))) {
    throw new Error(PIN_TAKEN_MESSAGE);
  }

  const pinHash = pin ? await hashSecret(pin) : null;
  const passwordHash = password ? await hashSecret(password) : null;

  await prisma.$transaction(async (tx) => {
    const employee = await tx.employee.create({
      data: {
        name,
        email,
        pin: pinHash,
        passwordHash,
      },
    });

    await tx.employeeBranch.create({
      data: {
        employeeId: employee.id,
        branchId: DEFAULT_BRANCH_ID,
        roleId: input.roleId,
        isPrimary: true,
        isCashier: input.isCashier,
      },
    });
    const role = await tx.role.findUnique({ where: { id: input.roleId }, select: { name: true } });
    await recordAudit(
      {
        action: "empleados.crear",
        actorId: actor.id,
        summary: `Dio de alta a ${name} como ${role?.name ?? "sin rol"}`,
        entityType: "Employee",
        entityId: employee.id,
        details: { rol: role?.name ?? null, cajero: input.isCashier, email },
      },
      tx
    );
  });

  revalidatePath("/empleados");
});

export type UpdateEmployeeInput = {
  employeeId: string;
  name: string;
  email?: string;
  pin?: string; // vacío = no cambiar
  password?: string; // vacío = no cambiar
  isActive: boolean;
  roleId: string;
  isCashier: boolean;
};

// Administración (y por lo tanto la gestión de empleados) es exclusiva del
// rol ADMINISTRADOR: si el único administrador activo pierde el rol o se
// desactiva, nadie puede volver a entrar a corregirlo desde la app
// (QA-001). Se valida contra la base, no contra lo que diga el cliente.
async function assertKeepsAnAdmin(employeeId: string, newRoleId: string, willBeActive: boolean) {
  const adminRole = await prisma.role.findUnique({ where: { name: "ADMINISTRADOR" } });
  if (!adminRole) return;
  const staysAdmin = newRoleId === adminRole.id && willBeActive;
  if (staysAdmin) return;

  const otherActiveAdmins = await prisma.employeeBranch.count({
    where: {
      branchId: DEFAULT_BRANCH_ID,
      roleId: adminRole.id,
      employeeId: { not: employeeId },
      employee: { isActive: true },
    },
  });
  if (otherActiveAdmins === 0) {
    throw new Error(
      "Debe quedar al menos un administrador activo. Asigna el rol ADMINISTRADOR a otra persona antes de cambiar este."
    );
  }
}

export const updateEmployee = safeAction(async function updateEmployee(input: UpdateEmployeeInput) {
  const actor = await requireEmployeeManager("EMPLEADO_MODIFICAR");

  const name = input.name.trim();
  if (!name) {
    throw new Error("El nombre es obligatorio.");
  }
  const pin = input.pin?.trim();
  const password = input.password?.trim();
  if (pin && !PIN_PATTERN.test(pin)) {
    throw new Error("El PIN debe ser numérico (4 a 6 dígitos).");
  }
  if (password && password.length < 8) {
    throw new Error("El password debe tener al menos 8 caracteres.");
  }
  if (!input.roleId) {
    throw new Error("Elige un rol.");
  }
  const email = normalizeEmail(input.email);
  await assertEmailAvailable(email, input.employeeId);
  if (pin && (await isPinTaken(pin, input.employeeId))) {
    throw new Error(PIN_TAKEN_MESSAGE);
  }
  // El PIN solo es único entre empleados ACTIVOS: mientras éste estuvo
  // desactivado, su PIN pudo asignarse a otra persona. Como está hasheado
  // no se puede comparar contra los demás, así que al reactivar se pide
  // uno nuevo (que sí pasa por isPinTaken).
  if (input.isActive && !pin) {
    const current = await prisma.employee.findUnique({
      where: { id: input.employeeId },
      select: { isActive: true, pin: true },
    });
    if (current && !current.isActive && current.pin) {
      throw new Error("Para reactivar a este empleado, asígnale un PIN nuevo (el anterior pudo quedar en uso por otra persona).");
    }
  }
  await assertKeepsAnAdmin(input.employeeId, input.roleId, input.isActive);

  const newPinHash = pin ? await hashSecret(pin) : undefined;
  const newPasswordHash = password ? await hashSecret(password) : undefined;

  const snapshot = async (db: Prisma.TransactionClient | typeof prisma) => {
    const e = await db.employee.findUnique({
      where: { id: input.employeeId },
      select: {
        name: true,
        email: true,
        isActive: true,
        branches: { where: { branchId: DEFAULT_BRANCH_ID }, select: { isCashier: true, role: { select: { name: true } } } },
      },
    });
    return e
      ? { nombre: e.name, email: e.email, activo: e.isActive, rol: e.branches[0]?.role.name ?? null, cajero: e.branches[0]?.isCashier ?? false }
      : null;
  };
  const before = await snapshot(prisma);

  await prisma.$transaction(async (tx) => {
    await tx.employee.update({
      where: { id: input.employeeId },
      data: {
        name,
        email,
        isActive: input.isActive,
        ...(newPinHash ? { pin: newPinHash } : {}),
        ...(newPasswordHash ? { passwordHash: newPasswordHash } : {}),
      },
    });

    await tx.employeeBranch.upsert({
      where: {
        employeeId_branchId: { employeeId: input.employeeId, branchId: DEFAULT_BRANCH_ID },
      },
      update: { roleId: input.roleId, isCashier: input.isCashier },
      create: {
        employeeId: input.employeeId,
        branchId: DEFAULT_BRANCH_ID,
        roleId: input.roleId,
        isPrimary: true,
        isCashier: input.isCashier,
      },
    });

    // Desactivado o con contraseña nueva: sus sesiones de Administración
    // abiertas se cierran (la propia, si se cambió su propia contraseña,
    // sigue abierta).
    if (!input.isActive || newPasswordHash) {
      const keep = input.employeeId === actor.id ? await getAdminSessionId() : null;
      await tx.adminSession.updateMany({
        where: { employeeId: input.employeeId, revokedAt: null, ...(keep ? { id: { not: keep } } : {}) },
        data: { revokedAt: new Date() },
      });
    }
    const after = await snapshot(tx);
    const cambios = diffFields(before, after);
    if (newPinHash) cambios.pin = { antes: "(oculto)", despues: "(oculto)" };
    if (newPasswordHash) cambios.password = { antes: "(oculto)", despues: "(oculto)" };
    const fields = Object.keys(cambios);
    if (fields.length > 0) {
      await recordAudit(
        {
          action: "empleados.editar",
          actorId: actor.id,
          summary: `Editó a ${name}: ${fields.join(", ")}`,
          entityType: "Employee",
          entityId: input.employeeId,
          details: { cambios },
        },
        tx
      );
    }
  });

  revalidatePath("/empleados");
  // Si alguien se quitó a sí mismo el rol o el acceso, el formulario debe
  // explicarlo en vez de que la siguiente página lo mande a /pos sin aviso.
  return { changedOwnAccess: actor?.id === input.employeeId };
});

// Tarjeta de empleado (PIN por venta): genera un código nuevo — si ya tenía
// una, la anterior deja de funcionar (tarjeta perdida o robada).
export const generateEmployeeBadge = safeAction(async function generateEmployeeBadge(employeeId: string) {
  await requireEmployeeManager("EMPLEADO_MODIFICAR");
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const updated = await prisma.employee.update({ where: { id: employeeId }, data: { badgeCode: generateBadgeCode() } });
      await recordAudit({
        action: "empleados.gafete",
        summary: `Generó un gafete nuevo para ${updated.name}`,
        entityType: "Employee",
        entityId: employeeId,
      });
      revalidatePath(`/empleados/${employeeId}`);
      return;
    } catch (err) {
      // Choque improbable con otro código (@unique): se intenta con otro.
      if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002")) throw err;
    }
  }
  throw new Error("No se pudo generar la tarjeta. Intenta de nuevo.");
});

// Quitar la tarjeta (sin reemplazo): el empleado vuelve a entrar solo con PIN.
export const removeEmployeeBadge = safeAction(async function removeEmployeeBadge(employeeId: string) {
  await requireEmployeeManager("EMPLEADO_MODIFICAR");
  const updated = await prisma.employee.update({ where: { id: employeeId }, data: { badgeCode: null } });
  await recordAudit({
    action: "empleados.gafete",
    summary: `Quitó el gafete de ${updated.name}`,
    entityType: "Employee",
    entityId: employeeId,
  });
  revalidatePath(`/empleados/${employeeId}`);
});
