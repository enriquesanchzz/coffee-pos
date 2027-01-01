import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireAdminPage } from "@/lib/admin-page";
import { hasPermission } from "@/lib/permissions";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { visibleReportSections } from "@/lib/navigation";
import { getPeakHours } from "@/lib/peak-hours";
import { MIN_SALES_FOR_STAFFING, PEAK_HOURS_HREF, PEAK_PERIODS, WEEKDAYS, WEEKDAY_NAMES, hourLabel, slotLabel, type HeatCell } from "@/lib/peak-hours-shared";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { SectionLayout, SectionLinksNav } from "@/components/layout/section-nav";
import { ModuleTabs } from "@/components/layout/module-screen";
import { sectionContentClass } from "@/components/layout/module-classes";
import { BarList } from "@/components/reportes/charts";
import { ReportCard, ReportNotice, ReportStat, ReportStats, ScrollArea, reportListClass, reportRowClass } from "@/components/reportes/report-parts";
import { cn, formatCurrency, pluralize } from "@/lib/utils";

export const metadata: Metadata = { title: "Horas pico · Reportes" };

// De miel claro a la tinta de la barra; en oscuro, de menos a más miel.
const LEVEL_CLASS: Record<HeatCell["level"], string> = {
  0: "bg-muted/60 text-muted-foreground",
  1: "bg-warning-muted dark:bg-nav-active/20",
  2: "bg-nav-active text-nav-active-foreground dark:bg-nav-active/40 dark:text-foreground",
  3: "bg-primary/75 text-primary-foreground dark:bg-nav-active/80 dark:text-nav-active-foreground",
  4: "bg-primary text-primary-foreground dark:bg-nav-active dark:text-nav-active-foreground",
};
const EMPTY = "Todavía no hay ventas en este periodo.";

const num = (n: number) => n.toLocaleString("es-MX", { maximumFractionDigits: 1 });

// Horas pico por día de la semana y hora, y cómo rinde cada cajero
// (lib/peak-hours-shared.ts). Mismo permiso que Estadísticas.
export default async function HorasPicoPage({ searchParams }: { searchParams: Promise<{ dias?: string }> }) {
  const employee = await requireAdminPage(PEAK_HOURS_HREF);
  const [canUtilidad, canInventario, canEstadisticas] = await Promise.all([
    hasPermission(employee.id, DEFAULT_BRANCH_ID, "REPORTE_UTILIDAD_VER"),
    hasPermission(employee.id, DEFAULT_BRANCH_ID, "REPORTE_INVENTARIO_VER"),
    hasPermission(employee.id, DEFAULT_BRANCH_ID, "ESTADISTICAS_GESTIONAR"),
  ]);
  if (!canEstadisticas) redirect("/reportes");

  const { dias } = await searchParams;
  const days = (PEAK_PERIODS as readonly number[]).includes(Number(dias)) ? Number(dias) : 28;
  const data = await getPeakHours(days);
  const weeks = days / 7;
  const reliable = data.totalSales >= MIN_SALES_FOR_STAFFING;
  const hours = Array.from({ length: data.lastHour - data.firstHour + 1 }, (_, i) => data.firstHour + i);
  const cell = (weekday: number, hour: number) => data.cells.find((c) => c.weekday === weekday && c.hour === hour)!;

  return (
    <AuthenticatedShell isAdmin employeeName={employee.name} contentClassName="overflow-hidden">
      <SectionLayout
        title="Reportes"
        nav={
          <SectionLinksNav
            label="Reportes"
            sections={visibleReportSections({ utilidad: canUtilidad, inventario: canInventario, estadisticas: canEstadisticas })}
            active={PEAK_HOURS_HREF}
          />
        }
        header={
          <ModuleTabs
            label="Periodo"
            active={`${PEAK_HOURS_HREF}?dias=${days}`}
            tabs={PEAK_PERIODS.map((d) => ({ href: `${PEAK_HOURS_HREF}?dias=${d}`, label: `${d / 7} semanas` }))}
          />
        }
      >
        <div className={sectionContentClass}>
          <h2 className="sr-only">Horas pico</h2>
          {data.totalSales > 0 && !reliable && (
            <ReportNotice testId="horas-aviso">
              {data.totalSales === 1 ? "Es 1 venta" : `Son ${data.totalSales} ventas`} en {weeks} semanas: todavía muy pocas para acomodar turnos.
            </ReportNotice>
          )}

          <ReportStats testId="horas-resumen" className={reliable ? "md:grid-cols-[3fr_2fr_2fr_2fr]" : "md:grid-cols-[3fr_2fr_2fr]"}>
            <ReportStat
              main
              label="Día con más ventas"
              value={<span className="inline-block first-letter:uppercase">{data.bestDay ? WEEKDAY_NAMES[data.bestDay.weekday] : "—"}</span>}
              note={data.bestDay ? pluralize(data.bestDay.sales, "venta") : undefined}
            />
            <ReportStat
              label="Hora con más ventas"
              value={data.bestHour ? hourLabel(data.bestHour.hour) : "—"}
              note={data.bestHour ? pluralize(data.bestHour.sales, "venta") : undefined}
            />
            <ReportStat label="Por semana" value={num(data.salesPerWeek)} note={`ventas · ${data.totalSales} en total`} />
            {reliable && (
              <ReportStat className="max-md:col-span-2" label="Para reforzar" value={data.reinforce.length} note="Horas fuertes con una sola persona cobrando" />
            )}
          </ReportStats>

          <ReportCard title="Ventas por día y hora">
            {data.totalSales === 0 ? (
              <p className="text-base text-muted-foreground">{EMPTY}</p>
            ) : (
              <>
                <p id="horas-descripcion" hidden>
                  {data.bestDay && `Día con más ventas: ${WEEKDAY_NAMES[data.bestDay.weekday]}, ${pluralize(data.bestDay.sales, "venta")}. `}
                  {data.bestHour && `Hora con más ventas: ${hourLabel(data.bestHour.hour)}, ${pluralize(data.bestHour.sales, "venta")}.`}
                </p>
                <ScrollArea label="Mapa de ventas por día y hora">
                  <table className="w-full border-separate border-spacing-1 text-sm" aria-label="Ventas por día y hora" aria-describedby="horas-descripcion">
                    <thead>
                      <tr>
                        <th scope="col" className="sticky left-0 z-10 bg-card">
                          <span className="sr-only">Día</span>
                        </th>
                        {hours.map((h) => (
                          <th key={h} scope="col" className="px-1 font-normal text-muted-foreground">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {WEEKDAYS.map((label, weekday) => (
                        <tr key={label}>
                          <th scope="row" className="sticky left-0 z-10 bg-card pr-2 text-left font-medium">
                            {label}
                          </th>
                          {hours.map((h) => {
                            const c = cell(weekday, h);
                            const title = `${slotLabel(weekday, h)}: ${pluralize(c.sales, "venta")}, ${formatCurrency(c.revenue)}${c.cashiers ? `, ${num(c.cashiers)} cajero(s)` : ""}`;
                            return (
                              <td
                                key={h}
                                title={title}
                                aria-label={title}
                                data-level={c.level}
                                className={cn("h-10 min-w-10 rounded-lg text-center font-semibold tabular-nums", LEVEL_CLASS[c.level])}
                              >
                                {c.sales || ""}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </ScrollArea>
              </>
            )}
          </ReportCard>

          {data.peaks.length > 0 && (
            <div className={cn("grid gap-4", reliable && "lg:grid-cols-2")}>
              <ReportCard title="Horas más fuertes">
                <ol className={reportListClass} aria-label="Horas más fuertes">
                  {data.peaks.map((p) => (
                    <li key={`${p.weekday}-${p.hour}`} className={reportRowClass}>
                      <span className="first-letter:uppercase">{slotLabel(p.weekday, p.hour)}</span>
                      <span className="flex-shrink-0 font-semibold tabular-nums">{pluralize(p.sales, "venta")}</span>
                    </li>
                  ))}
                </ol>
              </ReportCard>
              {reliable && (
                <ReportCard title="Para reforzar" testId="horas-reforzar">
                  {data.reinforce.length === 0 ? (
                    <p className="text-base text-muted-foreground">En las horas fuertes normalmente cobra más de una persona.</p>
                  ) : (
                    <ul className={reportListClass}>
                      {data.reinforce.slice(0, 6).map((c) => (
                        <li key={`${c.weekday}-${c.hour}`} className={reportRowClass}>
                          <span className="first-letter:uppercase">{slotLabel(c.weekday, c.hour)}</span>
                          <span className="text-right text-sm text-muted-foreground">
                            {pluralize(c.sales, "venta")} con {num(c.cashiers)} persona cobrando
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </ReportCard>
              )}
            </div>
          )}

          <ReportCard title="Por persona" note="Las ventas canceladas no cuentan.">
            <BarList
              label="Ventas por persona"
              emptyText={EMPTY}
              items={data.cashiers.map((c) => ({
                key: c.employeeId ?? c.name,
                name: c.name,
                value: c.sales,
                figure: pluralize(c.sales, "venta"),
                detail: `${formatCurrency(c.revenue)} · promedio ${formatCurrency(c.averageTicket)}`,
              }))}
            />
            {data.cashiers.length > 0 && (
              <details>
                <summary className="inline-flex min-h-11 cursor-pointer items-center text-base text-muted-foreground hover:text-foreground">
                  Ver cómo rinde cada quien
                </summary>
                <ScrollArea label="Ventas por cajero en tabla">
                  <table className="w-full text-base" aria-label="Ventas por cajero">
                    <thead className="text-left text-sm text-muted-foreground">
                      <tr>
                        <th className="py-2 pr-3 font-medium">Cajero</th>
                        <th className="px-3 py-2 text-right font-medium">Ventas</th>
                        <th className="px-3 py-2 text-right font-medium">Importe</th>
                        <th className="px-3 py-2 text-right font-medium">Promedio</th>
                        <th className="px-3 py-2 text-right font-medium">Horas con ventas</th>
                        <th className="px-3 py-2 text-right font-medium">Ventas por hora</th>
                        <th className="px-3 py-2 text-right font-medium">En horas pico</th>
                        <th className="py-2 pl-3 font-medium">Sus horas fuertes</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.cashiers.map((c) => (
                        <tr key={c.employeeId ?? c.name} className="border-t border-border">
                          <td className="py-2 pr-3 font-medium">{c.name}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{c.sales}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{formatCurrency(c.revenue)}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{formatCurrency(c.averageTicket)}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{c.activeHours}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{num(c.salesPerHour)}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{c.peakShare}%</td>
                          <td className="whitespace-nowrap py-2 pl-3 text-muted-foreground">{c.topHours.map((h) => hourLabel(h)).join(", ")}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </ScrollArea>
                <p className="pt-2 text-sm text-muted-foreground">Horas con ventas: cuántas horas distintas cobró al menos una.</p>
              </details>
            )}
          </ReportCard>
        </div>
      </SectionLayout>
    </AuthenticatedShell>
  );
}
