import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAdminPage } from "@/lib/admin-page";
import { hasPermission } from "@/lib/permissions";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { visibleReportSections } from "@/lib/navigation";
import { getStoreAnalytics } from "@/lib/store-analytics";
import { ANALYTICS_PERIODS } from "@/lib/store-analytics-shared";
import { formatShortDateTime } from "@/lib/time";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { SectionLayout, SectionLinksNav } from "@/components/layout/section-nav";
import { ModuleTabs } from "@/components/layout/module-screen";
import { sectionContentClass } from "@/components/layout/module-classes";
import { BarList, ColumnChart } from "@/components/reportes/charts";
import { ReportCard, ReportStat, ReportStats, ScrollArea, reportListClass, reportRowClass } from "@/components/reportes/report-parts";
import { pluralize } from "@/lib/utils";

export const metadata: Metadata = { title: "Tienda en línea · Reportes" };

const HREF = "/reportes/tienda";

function pct(v: number | null) {
  return v === null ? "—" : `${v.toLocaleString("es-MX", { maximumFractionDigits: 1 })}%`;
}
function ratio(v: number | null) {
  return v === null ? "—" : pct(Math.round(v * 1000) / 10);
}
function dayLabel(key: string) {
  const [y, m, d] = key.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return {
    label: date.toLocaleDateString("es-MX", { day: "2-digit", month: "short", timeZone: "UTC" }).replace("-", " "),
    title: date.toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }),
  };
}

// Analítica propia de la tienda (lib/store-analytics.ts): visitas, fuentes,
// embudo por producto y búsquedas sin resultado. Mismo permiso que
// Estadísticas.
export default async function TiendaReportPage({ searchParams }: { searchParams: Promise<{ dias?: string }> }) {
  const employee = await requireAdminPage(HREF);
  const [canUtilidad, canInventario, canEstadisticas] = await Promise.all([
    hasPermission(employee.id, DEFAULT_BRANCH_ID, "REPORTE_UTILIDAD_VER"),
    hasPermission(employee.id, DEFAULT_BRANCH_ID, "REPORTE_INVENTARIO_VER"),
    hasPermission(employee.id, DEFAULT_BRANCH_ID, "ESTADISTICAS_GESTIONAR"),
  ]);
  if (!canEstadisticas) redirect("/reportes");

  const { dias } = await searchParams;
  const days = (ANALYTICS_PERIODS as readonly number[]).includes(Number(dias)) ? Number(dias) : 30;
  const data = await getStoreAnalytics(days);
  const points = data.dailyVisits.map((d) => ({ key: d.date, ...dayLabel(d.date), value: d.visits }));
  const best = points.reduce((max, p) => (p.value > max.value ? p : max), points[0]);
  const bestText = best?.value > 0 ? `Mejor día: ${best.label}, ${pluralize(best.value, "visita")}` : undefined;

  return (
    <AuthenticatedShell isAdmin employeeName={employee.name} contentClassName="overflow-hidden">
      <SectionLayout
        title="Reportes"
        nav={
          <SectionLinksNav
            label="Reportes"
            sections={visibleReportSections({ utilidad: canUtilidad, inventario: canInventario, estadisticas: canEstadisticas })}
            active={HREF}
          />
        }
        header={
          <ModuleTabs
            label="Periodo"
            active={`${HREF}?dias=${days}`}
            tabs={ANALYTICS_PERIODS.map((d) => ({ href: `${HREF}?dias=${d}`, label: `${d} días` }))}
          />
        }
      >
        <div className={sectionContentClass}>
          <h2 className="sr-only">Tienda en línea</h2>
          <ReportStats testId="analitica-resumen" className="md:grid-cols-[3fr_2fr_2fr]">
            <ReportStat main label="Pedidos" value={data.orders.toLocaleString("es-MX")} note={`${pct(data.conversion)} de las visitas · sin cancelados`} />
            <ReportStat label="Visitas" value={data.visits.toLocaleString("es-MX")} />
            <ReportStat label="Visitantes" value={data.visitors.toLocaleString("es-MX")} note="Navegadores distintos" />
          </ReportStats>

          <ReportCard title="Visitas por día" aside={bestText}>
            <ColumnChart className="pt-5" unit="count" label="Visitas por día" description={bestText} emptyText="Todavía no hay visitas en este periodo." points={points} />
          </ReportCard>

          <ReportCard
            title="De dónde llegan"
            testId="analitica-fuentes"
            note={
              <>
                Para saber qué link funciona, agrégale <code className="whitespace-nowrap">?utm_source=nombre</code> (p. ej.{" "}
                <code className="whitespace-nowrap">/tienda?utm_source=volante</code>).
              </>
            }
          >
            <BarList
              label="Visitas por fuente"
              emptyText="Todavía no hay visitas en este periodo."
              items={data.sources.map((s) => ({
                key: s.source,
                name: s.source,
                value: s.visits,
                figure: pluralize(s.visits, "visita"),
                detail: `${pluralize(s.orders, "pedido")} · ${pct(s.conversion)}`,
              }))}
            />
          </ReportCard>

          <ReportCard title="Embudo por producto" note="Visitas que lo vieron, lo agregaron al carrito y pedidos que lo incluyen.">
            {data.funnel.length === 0 ? (
              <p className="text-base text-muted-foreground">Todavía no hay vistas de productos en este periodo.</p>
            ) : (
              <ScrollArea label="Embudo por producto">
                <table className="w-full text-base" data-testid="analitica-embudo">
                  <thead className="text-left text-sm text-muted-foreground">
                    <tr>
                      <th className="py-2 pr-3 font-medium">Producto</th>
                      <th className="px-3 py-2 text-right font-medium">Vistas</th>
                      <th className="px-3 py-2 text-right font-medium">Carrito</th>
                      <th className="px-3 py-2 text-right font-medium">Pedidos</th>
                      <th className="py-2 pl-3 font-medium">Qué revisar</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.funnel.map((r) => (
                      <tr key={r.productId} className="border-t border-border" data-testid={`embudo-${r.productId}`}>
                        <td className="min-w-40 py-1 pr-3">
                          <Link href={`/tienda/producto/${r.productId}`} className="inline-flex min-h-11 items-center font-medium hover:underline">
                            {r.name}
                          </Link>
                        </td>
                        <td className="px-3 py-1 text-right tabular-nums">{r.views}</td>
                        <td className="whitespace-nowrap px-3 py-1 text-right tabular-nums">
                          {r.carts} <span className="text-sm text-muted-foreground">({ratio(r.cartRate)})</span>
                        </td>
                        <td className="whitespace-nowrap px-3 py-1 text-right tabular-nums">
                          {r.orders} <span className="text-sm text-muted-foreground">({ratio(r.orderRate)})</span>
                        </td>
                        <td className="min-w-52 py-1 pl-3 text-sm text-muted-foreground">
                          {r.flag === "no-se-agrega"
                            ? "Lo ven y no lo agregan: precio, fotos o descripción"
                            : r.flag === "no-convierte"
                              ? "Lo agregan y no lo piden: envío o existencias"
                              : ""}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ScrollArea>
            )}
          </ReportCard>

          <ReportCard title="Búsquedas sin resultado" note="Productos que faltan o nombres que se escriben distinto.">
            {data.emptySearches.length === 0 ? (
              <p className="text-base text-muted-foreground">Ninguna en este periodo.</p>
            ) : (
              <ul className={reportListClass} data-testid="analitica-sin-resultado">
                {data.emptySearches.map((s) => (
                  <li key={s.query} className={reportRowClass}>
                    <span className="min-w-0 break-words font-medium">“{s.query}”</span>
                    <span className="text-right">
                      <span className="block font-semibold tabular-nums">{pluralize(s.empty, "vez", "veces")}</span>
                      <span className="block text-sm text-muted-foreground">última {formatShortDateTime(s.last)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </ReportCard>

          {data.topSearches.length > 0 && (
            <ReportCard title="Lo más buscado">
              <BarList
                label="Búsquedas"
                items={data.topSearches.map((s) => ({
                  key: s.query,
                  name: s.query,
                  value: s.searches,
                  figure: pluralize(s.searches, "vez", "veces"),
                  detail: s.empty > 0 ? `${s.empty} sin resultado` : undefined,
                }))}
              />
            </ReportCard>
          )}
          <p className="px-1 text-sm text-muted-foreground">Anónimo: no guarda IP ni datos del cliente.</p>
        </div>
      </SectionLayout>
    </AuthenticatedShell>
  );
}
