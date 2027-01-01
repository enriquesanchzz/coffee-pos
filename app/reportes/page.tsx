import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { hasPermission } from "@/lib/permissions";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { requireAdminPage } from "@/lib/admin-page";
import {
  getProfitReport,
  getInventoryReport,
  getRecipeCostReport,
  getStatsReport,
  resolveDateRange,
} from "@/lib/reports";
import { getProductCategories } from "@/lib/recipes";
import { getExpenses } from "@/lib/expenses";
import { getCustomerDemographics } from "@/lib/customers";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { SectionLayout, SectionLinksNav } from "@/components/layout/section-nav";
import { visibleReportSections } from "@/lib/navigation";
import { UtilidadReport } from "@/components/reportes/utilidad-report";
import { RecetasTable } from "@/components/reportes/recetas-table";
import { RecipeReportFilters } from "@/components/reportes/recipe-report-filters";
import { PeriodFilter } from "@/components/reportes/period-filter";
import { ReportNotice } from "@/components/reportes/report-parts";
import { sectionContentClass } from "@/components/layout/module-classes";
import { reportPeriods } from "@/lib/report-periods";
import { zonedDateKey } from "@/lib/time";
import { InventarioReport } from "@/components/reportes/inventario-report";
import { EstadisticasReport } from "@/components/reportes/estadisticas-report";
import { ClientesReport } from "@/components/reportes/clientes-report";
import { LealtadReport } from "@/components/reportes/lealtad-report";
import { getLoyaltyReport } from "@/lib/loyalty-report";
import { getBusinessSettings } from "@/lib/settings";
import type { VariantTemperature } from "@prisma/client";

export const metadata: Metadata = { title: "Reportes" };

type ReportesView = "utilidad" | "recetas" | "inventario" | "estadisticas" | "clientes" | "lealtad";

const VALID_VIEWS = new Set<ReportesView>(["utilidad", "recetas", "inventario", "estadisticas", "clientes", "lealtad"]);
// Las que muestran un periodo; Clientes y Recetas son de hoy.
const PERIOD_VIEWS = new Set<ReportesView>(["utilidad", "inventario", "estadisticas", "lealtad"]);
const VALID_TEMPERATURES = new Set(["CALIENTE", "FRIO", "FRAPPE"]);

// Consolida las 4 rutas sueltas de Reportes (+ Estadísticas de Clientes,
// que se muda aquí) en una sola con submenú a la izquierda — a diferencia
// de Productos/Inventario, cada reporte es una agregación cara con su
// propio rango de fechas, así que solo se hace fetch del reporte activo
// (`view`), no los 5 de una vez.
export default async function ReportesPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; from?: string; to?: string; category?: string; temperature?: string }>;
}) {
  const employee = await requireAdminPage("/reportes");

  const [canUtilidad, canInventario, canEstadisticas] = await Promise.all([
    hasPermission(employee.id, DEFAULT_BRANCH_ID, "REPORTE_UTILIDAD_VER"),
    hasPermission(employee.id, DEFAULT_BRANCH_ID, "REPORTE_INVENTARIO_VER"),
    hasPermission(employee.id, DEFAULT_BRANCH_ID, "ESTADISTICAS_GESTIONAR"),
  ]);

  const visible: ReportesView[] = [
    ...(canUtilidad ? (["utilidad", "recetas"] as ReportesView[]) : []),
    ...(canInventario ? (["inventario"] as ReportesView[]) : []),
    ...(canEstadisticas ? (["estadisticas", "clientes", "lealtad"] as ReportesView[]) : []),
  ];

  const params = await searchParams;
  const requestedView = VALID_VIEWS.has(params.view as ReportesView) ? (params.view as ReportesView) : visible[0];

  if (!requestedView) {
    // Sin ningún permiso de reportes: no hay nada que mostrar.
    redirect("/pos");
  }
  if (!visible.includes(requestedView)) {
    redirect("/pos");
  }

  const { from, to, fromStr, toStr, swapped } = resolveDateRange(params.from, params.to);
  const categoryId = params.category ?? "";
  const temperature = VALID_TEMPERATURES.has(params.temperature ?? "") ? (params.temperature as VariantTemperature) : "";
  const period = reportPeriods({
    view: requestedView,
    today: zonedDateKey(new Date()),
    from: fromStr,
    to: toStr,
    explicit: Boolean(params.from || params.to),
  });

  return (
    <AuthenticatedShell isAdmin employeeName={employee.name} contentClassName="overflow-hidden">
      <SectionLayout
        title="Reportes"
        nav={
          <SectionLinksNav
            label="Reportes"
            sections={visibleReportSections({ utilidad: canUtilidad, inventario: canInventario, estadisticas: canEstadisticas })}
            active={`/reportes?view=${requestedView}`}
          />
        }
        header={
          PERIOD_VIEWS.has(requestedView) ? (
            <PeriodFilter view={requestedView} {...period} from={fromStr} to={toStr} />
          ) : requestedView === "recetas" ? (
            <RecipeReportFilters categories={await getProductCategories({ systemToo: true })} categoryId={categoryId} temperature={temperature} />
          ) : undefined
        }
      >
        <div className={sectionContentClass}>
          {swapped && <ReportNotice>“Desde” era posterior a “Hasta”: se intercambiaron.</ReportNotice>}
          {requestedView === "utilidad" && (
            <UtilidadReport report={await getProfitReport(from, to)} expenses={(await getExpenses(fromStr, toStr)).totals} />
          )}
          {requestedView === "recetas" && <RecetasReportSection categoryId={categoryId} temperature={temperature} />}
          {requestedView === "inventario" && <InventarioReport report={await getInventoryReport(from, to)} />}
          {requestedView === "estadisticas" && <EstadisticasReport report={await getStatsReport(from, to)} fromStr={fromStr} toStr={toStr} />}
          {requestedView === "clientes" && <ClientesReport demographics={await getCustomerDemographics()} />}
          {requestedView === "lealtad" && (
            <LealtadReport report={await getLoyaltyReport(from, to, (await getBusinessSettings()).loyaltyBudget)} />
          )}
        </div>
      </SectionLayout>
    </AuthenticatedShell>
  );
}

async function RecetasReportSection({ categoryId, temperature }: { categoryId: string; temperature: VariantTemperature | "" }) {
  const items = await getRecipeCostReport({ categoryId: categoryId || undefined, temperature: temperature || undefined });
  return (
    <>
      <h2 className="sr-only">Costo de recetas</h2>
      {items.length === 0 ? (
        <p className="rounded-2xl bg-card px-4 py-5 text-base font-medium">No hay recetas activas con estos filtros.</p>
      ) : (
        <RecetasTable items={items} />
      )}
      <p className="px-1 text-sm text-muted-foreground">Costo de hoy, con lo cotizado de cada ingrediente en Compras.</p>
    </>
  );
}
