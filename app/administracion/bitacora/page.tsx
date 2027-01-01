import type { Metadata } from "next";
import { requireAdminPage } from "@/lib/admin-page";
import { getAuditActors, getAuditLog, isAuditCategory } from "@/lib/audit-log";
import { AUDIT_CATEGORIES, auditActionLabel, auditCategory, auditDetail } from "@/lib/audit-shared";
import { isDateKey } from "@/lib/expense-shared";
import { addDaysToKey, formatDateTime, formatDayMonth, formatLongDate, formatTime, zonedDateKey } from "@/lib/time";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { AuditBoard, type AuditEntry } from "@/components/administracion/audit-board";

export const metadata: Metadata = { title: "Bitácora" };

type Params = { categoria?: string; empleado?: string; desde?: string; hasta?: string; q?: string; pagina?: string };

// Bitácora (lib/audit.ts). Solo lectura: no hay forma de editar ni borrar
// una entrada.
export default async function BitacoraPage({ searchParams }: { searchParams: Promise<Params> }) {
  const employee = await requireAdminPage("/administracion/bitacora");
  const params = await searchParams;
  const category = isAuditCategory(params.categoria) ? params.categoria : undefined;
  const from = isDateKey(params.desde) ? params.desde : undefined;
  const to = isDateKey(params.hasta) ? params.hasta : undefined;
  const q = params.q?.trim().slice(0, 80) || undefined;
  const page = Math.max(1, Math.floor(Number(params.pagina)) || 1);

  const [actors, log] = await Promise.all([
    getAuditActors(),
    getAuditLog({ category, actorId: params.empleado || undefined, from, to, q, page }),
  ]);

  const today = zonedDateKey(new Date());
  const yesterday = addDaysToKey(today, -1);
  const entries: AuditEntry[] = log.rows.map((row) => {
    const day = zonedDateKey(row.createdAt);
    const cat = auditCategory(row.action);
    return {
      id: row.id,
      day,
      dayLabel:
        day === today ? "Hoy" : day === yesterday ? "Ayer" : day.slice(0, 4) === today.slice(0, 4) ? formatDayMonth(row.createdAt) : formatLongDate(row.createdAt),
      time: formatTime(row.createdAt, { hour: "numeric", minute: "2-digit" }),
      dateTime: formatDateTime(row.createdAt),
      action: auditActionLabel(row.action),
      category: cat ? AUDIT_CATEGORIES[cat] : null,
      summary: row.summary,
      actor: row.actorName ?? "Sin identificar",
      ip: row.ip,
      saleId: row.entityType === "Sale" ? row.entityId : null,
      ...auditDetail(row.details),
    };
  });

  return (
    <AuthenticatedShell isAdmin employeeName={employee.name} contentClassName="overflow-hidden">
      <AuditBoard
        entries={entries}
        actors={actors}
        total={log.total}
        page={page}
        pages={log.pages}
        filters={{ categoria: category ?? "", empleado: params.empleado ?? "", desde: from ?? "", hasta: to ?? "", q: q ?? "" }}
      />
    </AuthenticatedShell>
  );
}
