import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAdminPage } from "@/lib/admin-page";
import { hasPermission } from "@/lib/permissions";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { REPORTES_SECTIONS } from "@/lib/navigation";
import { getReconciliationMonth } from "@/lib/reconciliation";
import { CONCILIACION_HREF } from "@/lib/reconciliation-shared";
import { parseMonthKey, shiftMonth } from "@/lib/expense-shared";
import { formatDateTime, zonedDateKey } from "@/lib/time";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { SectionLayout, SectionLinksNav } from "@/components/layout/section-nav";
import { ReconciliationManager } from "@/components/reportes/reconciliation-manager";
import { buttonVariants } from "@/components/ui/button";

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
  const allowedViews = new Set([
    "utilidad",
    "recetas",
    ...(canInventario ? ["inventario"] : []),
    ...(canEstadisticas ? ["estadisticas", "clientes"] : []),
  ]);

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
        description="Utilidad, conciliación de pagos, costo de recetas, inventario, estadísticas y clientes."
        nav={
          <SectionLinksNav
            label="Reportes"
            sections={REPORTES_SECTIONS.filter((s) => s.href === CONCILIACION_HREF || allowedViews.has(s.href.split("view=")[1]))}
            active={CONCILIACION_HREF}
          />
        }
      >
        <div className="mx-auto flex max-w-4xl flex-col gap-4 p-4 sm:p-6">
          <div>
            <h2 className="text-lg font-semibold">Conciliación de pagos</h2>
            <p className="text-sm text-muted-foreground">
              Compara lo cobrado con tarjeta y transferencia contra lo que reporta la terminal o llegó al banco, y
              confirma cada transferencia en tu banca en línea. El efectivo se cuadra en el corte de caja.
            </p>
          </div>

          <nav aria-label="Mes" className="flex items-center justify-between gap-2">
            <Link href={`${CONCILIACION_HREF}?mes=${previous}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
              ← {monthName(previous)}
            </Link>
            <h3 className="text-base font-semibold capitalize" data-testid="conciliacion-mes">
              {monthName(month)}
            </h3>
            {month < currentMonth ? (
              <Link href={`${CONCILIACION_HREF}?mes=${next}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                {monthName(next)} →
              </Link>
            ) : (
              <span aria-hidden="true" />
            )}
          </nav>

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
