import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { redirect } from "next/navigation";
import { requireAdminPage } from "@/lib/admin-page";
import { hasPermission } from "@/lib/permissions";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { visibleReportSections } from "@/lib/navigation";
import { getReconciliationMonth } from "@/lib/reconciliation";
import { CONCILIACION_HREF } from "@/lib/reconciliation-shared";
import { parseMonthKey, shiftMonth } from "@/lib/expense-shared";
import { formatDateTime, zonedDateKey } from "@/lib/time";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { SectionLayout, SectionLinksNav } from "@/components/layout/section-nav";
import { ReconciliationManager } from "@/components/reportes/reconciliation-manager";
import { roundButtonClass, sectionContentClass } from "@/components/layout/module-classes";

export const metadata: Metadata = { title: "Conciliación de pagos" };

function monthName(key: string) {
  const { year, month } = parseMonthKey(key)!;
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString("es-MX", { month: "long", year: "numeric", timeZone: "UTC" });
}

// Conciliación de pagos con tarjeta y transferencia (lib/reconciliation.ts,
// actions/reconciliation.ts). Mismo permiso que Reportes → Utilidad.
export default async function ConciliacionPage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const employee = await requireAdminPage(CONCILIACION_HREF);
  const [canUtilidad, canInventario, canEstadisticas] = await Promise.all([
    hasPermission(employee.id, DEFAULT_BRANCH_ID, "REPORTE_UTILIDAD_VER"),
    hasPermission(employee.id, DEFAULT_BRANCH_ID, "REPORTE_INVENTARIO_VER"),
    hasPermission(employee.id, DEFAULT_BRANCH_ID, "ESTADISTICAS_GESTIONAR"),
  ]);
  if (!canUtilidad) redirect("/reportes");

  const today = zonedDateKey(new Date());
  const currentMonth = today.slice(0, 7);
  const { mes } = await searchParams;
  const month = parseMonthKey(mes) && mes! <= currentMonth ? mes! : currentMonth;
  const data = await getReconciliationMonth(month);
  const previous = shiftMonth(month, -1);
  const next = shiftMonth(month, 1);

  return (
    <AuthenticatedShell isAdmin employeeName={employee.name} contentClassName="overflow-hidden">
      <SectionLayout
        title="Reportes"
        nav={
          <SectionLinksNav
            label="Reportes"
            sections={visibleReportSections({ utilidad: canUtilidad, inventario: canInventario, estadisticas: canEstadisticas })}
            active={CONCILIACION_HREF}
          />
        }
        header={
          <nav aria-label="Mes" className="flex items-center gap-2">
            <Link href={`${CONCILIACION_HREF}?mes=${previous}`} aria-label={`Ver ${monthName(previous)}`} className={roundButtonClass}>
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            </Link>
            <p className="min-w-44 text-center text-lg font-semibold first-letter:uppercase" data-testid="conciliacion-mes">
              {monthName(month)}
            </p>
            {month < currentMonth && (
              <Link href={`${CONCILIACION_HREF}?mes=${next}`} aria-label={`Ver ${monthName(next)}`} className={roundButtonClass}>
                <ChevronRight className="h-5 w-5" aria-hidden="true" />
              </Link>
            )}
          </nav>
        }
      >
        <div className={sectionContentClass}>
          <h2 className="sr-only">Conciliación de pagos</h2>
          <p className="px-1 text-sm text-muted-foreground">
            Compara lo cobrado contra lo que reporta la terminal o llegó al banco. El efectivo se cuadra en el corte de caja.
          </p>
          <ReconciliationManager
            key={month}
            employeeId={employee.id}
            rows={data.rows}
            summary={data.summary}
            unverifiedTransfers={data.unverifiedTransfers}
            transfers={data.transfers.map((t) => ({
              ...t,
              createdAt: formatDateTime(t.createdAt),
              verifiedAt: t.verifiedAt ? formatDateTime(t.verifiedAt) : null,
            }))}
          />
        </div>
      </SectionLayout>
    </AuthenticatedShell>
  );
}
