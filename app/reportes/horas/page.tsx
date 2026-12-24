import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAdminPage } from "@/lib/admin-page";
import { hasPermission } from "@/lib/permissions";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { visibleReportSections } from "@/lib/navigation";
import { getPeakHours } from "@/lib/peak-hours";
import { PEAK_HOURS_HREF, PEAK_PERIODS, WEEKDAYS, WEEKDAY_NAMES, hourLabel, slotLabel, type HeatCell } from "@/lib/peak-hours-shared";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { SectionLayout, SectionLinksNav } from "@/components/layout/section-nav";
import { StatCard } from "@/components/ui/stat-card";
import { cn, formatCurrency } from "@/lib/utils";

export const metadata: Metadata = { title: "Horas pico · Reportes" };

const LEVEL_CLASS: Record<HeatCell["level"], string> = {
  0: "bg-muted/40 text-muted-foreground",
  1: "bg-primary/15",
  2: "bg-primary/35",
  3: "bg-primary/60 text-primary-foreground",
  4: "bg-primary text-primary-foreground",
};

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
  const hours = Array.from({ length: data.lastHour - data.firstHour + 1 }, (_, i) => data.firstHour + i);
  const cell = (weekday: number, hour: number) => data.cells.find((c) => c.weekday === weekday && c.hour === hour)!;

  return (
    <AuthenticatedShell isAdmin employeeName={employee.name} contentClassName="overflow-hidden">
      <SectionLayout
        title="Reportes"
        description="Utilidad, conciliación de pagos, costo de recetas, inventario, estadísticas y clientes."
        nav={
          <SectionLinksNav
            label="Reportes"
            sections={visibleReportSections({ utilidad: canUtilidad, inventario: canInventario, estadisticas: canEstadisticas })}
            active={PEAK_HOURS_HREF}
          />
        }
      >
        <div className="mx-auto flex max-w-5xl flex-col gap-6 p-4 sm:p-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">Horas pico</h2>
              <p className="text-sm text-muted-foreground">
                Ventas promedio por semana en cada día y hora, y cómo rinde cada cajero. Para acomodar turnos donde hay más gente.
              </p>
            </div>
            <nav aria-label="Periodo" className="flex gap-1">
              {PEAK_PERIODS.map((d) => (
                <Link
                  key={d}
                  href={`${PEAK_HOURS_HREF}?dias=${d}`}
                  aria-current={d === days ? "page" : undefined}
                  className={cn(
                    "inline-flex min-h-11 items-center rounded-md border px-3 text-sm",
                    d === days ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-muted"
                  )}
                >
                  {d / 7} semanas
                </Link>
              ))}
            </nav>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="horas-resumen">
            <StatCard label="Ventas por semana" value={num(data.salesPerWeek)} hint={`${data.totalSales} en ${days / 7} semanas`} />
            <StatCard
              label="Día más fuerte"
              value={data.bestDay ? WEEKDAY_NAMES[data.bestDay.weekday] : "—"}
              hint={data.bestDay ? `${num(data.bestDay.sales)} ventas por semana` : undefined}
            />
            <StatCard
              label="Hora más fuerte"
              value={data.bestHour ? `${hourLabel(data.bestHour.hour)}–${hourLabel(data.bestHour.hour + 1)}` : "—"}
              hint={data.bestHour ? `${num(data.bestHour.sales)} ventas por semana` : undefined}
            />
            <StatCard
              label="Para reforzar"
              value={String(data.reinforce.length)}
              hint="Horas fuertes con una sola persona cobrando"
            />
          </div>

          <section className="flex flex-col gap-2">
            <h3 className="text-base font-semibold">Mapa de calor</h3>
            {data.totalSales === 0 ? (
              <p className="text-sm text-muted-foreground">Todavía no hay ventas en este periodo.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="border-separate border-spacing-0.5 text-xs" aria-label="Ventas por día y hora">
                  <thead>
                    <tr>
                      <th className="sr-only">Día</th>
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
                        <th scope="row" className="pr-2 text-left font-medium">
                          {label}
                        </th>
                        {hours.map((h) => {
                          const c = cell(weekday, h);
                          const title = `${slotLabel(weekday, h)}: ${num(c.sales)} ventas por semana, ${formatCurrency(c.revenue)}${c.cashiers ? `, ${num(c.cashiers)} cajero(s)` : ""}`;
                          return (
                            <td
                              key={h}
                              title={title}
                              aria-label={title}
                              data-level={c.level}
                              className={cn("h-8 min-w-9 rounded text-center tabular-nums", LEVEL_CLASS[c.level])}
                            >
                              {c.sales > 0 ? num(c.sales) : ""}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="text-xs text-muted-foreground">Cada cuadro: ventas promedio por semana. Más oscuro, más ventas. Pasa el dedo o el cursor para ver el importe.</p>
          </section>

          {data.peaks.length > 0 && (
            <section className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-2">
                <h3 className="text-base font-semibold">Horas más fuertes</h3>
                <ol className="flex flex-col gap-1 text-sm" aria-label="Horas más fuertes">
                  {data.peaks.map((p) => (
                    <li key={`${p.weekday}-${p.hour}`} className="flex justify-between gap-3">
                      <span className="first-letter:uppercase">{slotLabel(p.weekday, p.hour)}</span>
                      <span className="tabular-nums text-muted-foreground">{num(p.sales)} ventas</span>
                    </li>
                  ))}
                </ol>
              </div>
              <div className="flex flex-col gap-2" data-testid="horas-reforzar">
                <h3 className="text-base font-semibold">Para reforzar</h3>
                {data.reinforce.length === 0 ? (
                  <p className="text-sm text-muted-foreground">En las horas fuertes normalmente cobra más de una persona.</p>
                ) : (
                  <ul className="flex flex-col gap-1 text-sm">
                    {data.reinforce.slice(0, 6).map((c) => (
                      <li key={`${c.weekday}-${c.hour}`}>
                        <span className="first-letter:uppercase">{slotLabel(c.weekday, c.hour)}</span>
                        <span className="text-muted-foreground"> · {num(c.sales)} ventas con {num(c.cashiers)} persona cobrando</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          )}

          <section className="flex flex-col gap-2">
            <h3 className="text-base font-semibold">Por cajero</h3>
            {data.cashiers.length === 0 ? (
              <p className="text-sm text-muted-foreground">Todavía no hay ventas en este periodo.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm" aria-label="Ventas por cajero">
                  <thead className="text-left text-xs text-muted-foreground">
                    <tr>
                      <th className="py-1 font-normal">Cajero</th>
                      <th className="py-1 text-right font-normal">Ventas</th>
                      <th className="py-1 text-right font-normal">Importe</th>
                      <th className="py-1 text-right font-normal">Ticket prom.</th>
                      <th className="py-1 text-right font-normal">Horas con ventas</th>
                      <th className="py-1 text-right font-normal">Ventas por hora</th>
                      <th className="py-1 text-right font-normal">En horas pico</th>
                      <th className="py-1 pl-3 font-normal">Sus horas fuertes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.cashiers.map((c) => (
                      <tr key={c.employeeId ?? c.name} className="border-t border-border">
                        <td className="py-1.5 font-medium">{c.name}</td>
                        <td className="py-1.5 text-right tabular-nums">{c.sales}</td>
                        <td className="py-1.5 text-right tabular-nums">{formatCurrency(c.revenue)}</td>
                        <td className="py-1.5 text-right tabular-nums">{formatCurrency(c.averageTicket)}</td>
                        <td className="py-1.5 text-right tabular-nums">{c.activeHours}</td>
                        <td className="py-1.5 text-right tabular-nums">{num(c.salesPerHour)}</td>
                        <td className="py-1.5 text-right tabular-nums">{c.peakShare}%</td>
                        <td className="py-1.5 pl-3 text-muted-foreground">{c.topHours.map((h) => hourLabel(h)).join(", ")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="text-xs text-muted-foreground">
              Horas con ventas: cuántas horas distintas cobró al menos una venta. Ventas canceladas no cuentan.
            </p>
          </section>
        </div>
      </SectionLayout>
    </AuthenticatedShell>
  );
}
