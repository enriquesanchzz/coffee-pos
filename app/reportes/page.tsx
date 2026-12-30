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
import { RecetasReport } from "@/components/reportes/recetas-report";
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

  return (
    <AuthenticatedShell isAdmin employeeName={employee.name} contentClassName="overflow-hidden">
      <SectionLayout
        title="Reportes"
        description="Utilidad, conciliación de pagos, costo de recetas, inventario, estadísticas, clientes y lealtad."
        nav={
          <SectionLinksNav
            label="Reportes"
            sections={visibleReportSections({ utilidad: canUtilidad, inventario: canInventario, estadisticas: canEstadisticas })}
            active={`/reportes?view=${requestedView}`}
          />
        }
      >
        <div className="mx-auto max-w-4xl p-4 sm:p-6">
          {swapped && (
            <p className="mb-3 rounded-md border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
              La fecha “Desde” era posterior a “Hasta” — se intercambiaron para mostrar el rango.
            </p>
          )}
          {requestedView === "utilidad" && (
            <UtilidadReport
              report={await getProfitReport(from, to)}
              expenses={(await getExpenses(fromStr, toStr)).totals}
              fromStr={fromStr}
              toStr={toStr}
            />
          )}

          {requestedView === "recetas" && (
            <RecetasReportSection categoryParam={params.category} temperatureParam={params.temperature} />
          )}

          {requestedView === "inventario" && (
            <InventarioReport report={await getInventoryReport(from, to)} fromStr={fromStr} toStr={toStr} />
          )}

          {requestedView === "estadisticas" && (
            <EstadisticasReport report={await getStatsReport(from, to)} fromStr={fromStr} toStr={toStr} />
          )}

          {requestedView === "clientes" && <ClientesReport demographics={await getCustomerDemographics()} />}

          {requestedView === "lealtad" && (
            <LealtadReport
              report={await getLoyaltyReport(from, to, (await getBusinessSettings()).loyaltyBudget)}
              fromStr={fromStr}
              toStr={toStr}
            />
          )}
        </div>
      </SectionLayout>
    </AuthenticatedShell>
  );
}

async function RecetasReportSection({
  categoryParam,
  temperatureParam,
}: {
  categoryParam?: string;
  temperatureParam?: string;
}) {
  const categoryId = categoryParam ?? "";
  const temperature = VALID_TEMPERATURES.has(temperatureParam ?? "")
    ? (temperatureParam as VariantTemperature)
    : undefined;

  const [items, categories] = await Promise.all([
    getRecipeCostReport({ categoryId: categoryId || undefined, temperature }),
    getProductCategories({ systemToo: true }),
  ]);

  return <RecetasReport items={items} categories={categories} categoryId={categoryId} temperature={temperatureParam ?? ""} />;
}
