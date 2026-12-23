import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { DEFAULT_BRANCH_ID } from "./constants";
import { AUDIT_CATEGORIES, type AuditCategory } from "./audit-shared";
import { zonedEndOfDay, zonedStartOfDay } from "./time";

export const AUDIT_PAGE_SIZE = 50;

export type AuditLogFilters = {
  category?: AuditCategory;
  actorId?: string;
  from?: string; // YYYY-MM-DD
  to?: string;
  q?: string;
  page: number;
};

export type AuditLogRow = {
  id: string;
  createdAt: Date;
  action: string;
  summary: string;
  actorName: string | null;
  entityType: string | null;
  entityId: string | null;
  details: Prisma.JsonValue;
  ip: string | null;
};

export function isAuditCategory(value: string | undefined): value is AuditCategory {
  return value !== undefined && value in AUDIT_CATEGORIES;
}

export async function getAuditLog(filters: AuditLogFilters) {
  const where: Prisma.AuditLogWhereInput = { branchId: DEFAULT_BRANCH_ID };
  if (filters.category) where.action = { startsWith: `${filters.category}.` };
  if (filters.actorId) where.actorId = filters.actorId;
  if (filters.from || filters.to) {
    where.createdAt = {
      ...(filters.from ? { gte: zonedStartOfDay(filters.from) } : {}),
      ...(filters.to ? { lte: zonedEndOfDay(filters.to) } : {}),
    };
  }
  if (filters.q) where.summary = { contains: filters.q, mode: "insensitive" };

  const [total, logs] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (filters.page - 1) * AUDIT_PAGE_SIZE,
      take: AUDIT_PAGE_SIZE,
      include: { actor: { select: { name: true } } },
    }),
  ]);

  const rows: AuditLogRow[] = logs.map((log) => ({
    id: log.id,
    createdAt: log.createdAt,
    action: log.action,
    summary: log.summary,
    actorName: log.actor?.name ?? null,
    entityType: log.entityType,
    entityId: log.entityId,
    details: log.details,
    ip: log.ip,
  }));
  return { rows, total, pages: Math.max(1, Math.ceil(total / AUDIT_PAGE_SIZE)) };
}

// Empleados que aparecen en la bitácora (para el filtro).
export async function getAuditActors() {
  return prisma.employee.findMany({
    where: { auditLogs: { some: { branchId: DEFAULT_BRANCH_ID } } },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
}
