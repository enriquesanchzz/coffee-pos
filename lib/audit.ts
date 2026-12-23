import "server-only";
import { headers } from "next/headers";
import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "./prisma";
import { DEFAULT_BRANCH_ID } from "./constants";
import { getSessionEmployeeId } from "./session";
import { diffFields, hasChanges, type AuditAction } from "./audit-shared";

type Db = PrismaClient | Prisma.TransactionClient;

export type AuditEntry = {
  action: AuditAction;
  summary: string;
  // Por omisión, el empleado de la sesión.
  actorId?: string | null;
  entityType?: string;
  entityId?: string;
  details?: Prisma.InputJsonValue;
  branchId?: string;
};

async function requestIp() {
  try {
    const h = await headers();
    return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || null;
  } catch {
    // Fuera de una petición (scripts, pruebas).
    return null;
  }
}

async function sessionActor() {
  try {
    return await getSessionEmployeeId();
  } catch {
    return null;
  }
}

// Registra un evento en la bitácora. Dentro de una transacción (`db` = tx)
// se guarda o se revierte junto con el cambio. Fuera de una, un fallo de la
// bitácora no debe tumbar la operación: se reporta en el log del servidor.
export async function recordAudit(entry: AuditEntry, db: Db = prisma) {
  const data = {
    branchId: entry.branchId ?? DEFAULT_BRANCH_ID,
    actorId: entry.actorId === undefined ? await sessionActor() : entry.actorId,
    action: entry.action,
    entityType: entry.entityType ?? null,
    entityId: entry.entityId ?? null,
    summary: entry.summary.slice(0, 500),
    details: entry.details,
    ip: await requestIp(),
  };
  if (db !== prisma) {
    await db.auditLog.create({ data });
    return;
  }
  try {
    await prisma.auditLog.create({ data });
  } catch (err) {
    console.error("[bitácora] no se pudo registrar", entry.action, err);
  }
}

// Configuración: compara la fila de la sucursal (y, si se da, otra fila de
// configuración) antes y después de la acción, y registra lo que cambió.
// Si la acción falla no se registra nada.
type ConfigSnapshot = () => Promise<Record<string, unknown> | null>;

const branchSnapshot: ConfigSnapshot = () =>
  prisma.branch.findUnique({ where: { id: DEFAULT_BRANCH_ID } }) as Promise<Record<string, unknown> | null>;

export function auditSettings<A extends unknown[], R>(
  section: string,
  action: (...args: A) => Promise<R>,
  snapshot: ConfigSnapshot = branchSnapshot
): (...args: A) => Promise<R> {
  return async (...args: A) => {
    const before = await snapshot();
    const result = await action(...args);
    const after = await snapshot();
    const changes = diffFields(before, after);
    if (hasChanges(changes)) {
      const fields = Object.keys(changes);
      await recordAudit({
        action: "configuracion.cambiar",
        summary: `${section}: ${fields.length === 1 ? fields[0] : `${fields.length} ajustes`}`,
        entityType: "Configuracion",
        entityId: section,
        details: { cambios: changes } as Prisma.InputJsonValue,
      });
    }
    return result;
  };
}

// Envuelve una acción y, si termina bien, registra un resumen con los datos
// que se guardaron (sin employeeId ni secretos).
export function audited<I extends { employeeId: string }, R>(
  action: AuditAction,
  describe: (input: I) => { summary: string; entityType?: string; entityId?: string },
  fn: (input: I) => Promise<R>
): (input: I) => Promise<R> {
  return async (input: I) => {
    const result = await fn(input);
    const { employeeId, ...rest } = input;
    const datos: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(rest)) {
      datos[key] = /pin|password|token|secret/i.test(key) ? "(oculto)" : value;
    }
    const text = JSON.stringify(datos);
    await recordAudit({
      action,
      actorId: employeeId,
      ...describe(input),
      details: (text.length > 4000 ? { resumen: `${text.slice(0, 4000)}…` } : datos) as Prisma.InputJsonValue,
    });
    return result;
  };
}
