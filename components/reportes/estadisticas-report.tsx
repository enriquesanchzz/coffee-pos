import type { StatsReport } from "@/lib/reports";
import { BarList, ColumnChart, type ColumnPoint } from "./charts";
import { ReportCard, ReportStat, ReportStats, ScrollArea, reportListClass, reportRowClass } from "./report-parts";
import { BUSINESS_UNIT_LABELS } from "@/lib/business-unit";
import { PAYMENT_METHOD_LABELS } from "@/lib/settings-shared";
import { cn, formatCurrency, pluralize } from "@/lib/utils";
import { addDaysToKey, formatDateTime } from "@/lib/time";

// Mismas etiquetas que components/pos/cart-panel.tsx (no exportadas desde
// ahí, es una const local de ese archivo) — "Mesa" es CONSUMO_LOCAL.
const orderTypeLabels: Record<string, string> = {
  CONSUMO_LOCAL: "Mesa",
  PARA_LLEVAR: "Para llevar",
  DOMICILIO: "A domicilio",
};

// Más días que esto se agrupan por semana: las columnas diarias ya no
// caben con su separación.
const MAX_DAILY_COLUMNS = 62;

function keyToDate(key: string) {
  return new Date(`${key}T12:00:00Z`);
}
const shortDay = new Intl.DateTimeFormat("es-MX", { day: "2-digit", month: "short", timeZone: "UTC" });
const longDay = new Intl.DateTimeFormat("es-MX", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

function salesText(count: number) {
  return pluralize(count, "venta");
}

// Todos los días del periodo (también los de $0, para no esconder huecos);
// por semana (desde el lunes) si son muchos.
export function dailyPoints(report: StatsReport, fromStr: string, toStr: string): { points: ColumnPoint[]; weekly: boolean } {
  const byDay = new Map(report.dailySales.map((d) => [d.date, d]));
  const days: string[] = [];
  for (let key = fromStr; key <= toStr && days.length < 1000; key = addDaysToKey(key, 1)) days.push(key);
  if (days.length <= MAX_DAILY_COLUMNS) {
    return {
      weekly: false,
      points: days.map((key) => {
        const d = byDay.get(key);
        return {
          key,
          label: shortDay.format(keyToDate(key)).replace(".", "").replace("-", " "),
          title: longDay.format(keyToDate(key)),
          value: d?.revenue ?? 0,
          detail: salesText(d?.salesCount ?? 0),
        };
      }),
    };
  }
  const weeks = new Map<string, { revenue: number; salesCount: number }>();
  for (const key of days) {
    const weekday = (keyToDate(key).getUTCDay() + 6) % 7; // lunes = 0
    const weekKey = addDaysToKey(key, -weekday);
    const w = weeks.get(weekKey) ?? { revenue: 0, salesCount: 0 };
    const d = byDay.get(key);
    w.revenue += d?.revenue ?? 0;
    w.salesCount += d?.salesCount ?? 0;
    weeks.set(weekKey, w);
  }
  return {
    weekly: true,
    points: Array.from(weeks.entries()).map(([key, w]) => ({
      key,
      label: shortDay.format(keyToDate(key)).replace(".", "").replace("-", " "),
      title: `Semana del ${longDay.format(keyToDate(key))}`,
      value: w.revenue,
      detail: salesText(w.salesCount),
    })),
  };
}

// De la primera a la última hora con ventas, incluidas las de $0 en medio.
function hourlyPoints(report: StatsReport): ColumnPoint[] {
  if (report.hourlySales.length === 0) return [];
  const byHour = new Map(report.hourlySales.map((h) => [h.hour, h]));
  const first = report.hourlySales[0].hour;
  const last = report.hourlySales[report.hourlySales.length - 1].hour;
  const points: ColumnPoint[] = [];
  for (let hour = first; hour <= last; hour++) {
    const h = byHour.get(hour);
    const hh = String(hour).padStart(2, "0");
    points.push({
      key: String(hour),
      label: hh,
      title: `${hh}:00 – ${hh}:59`,
      value: h?.revenue ?? 0,
      detail: salesText(h?.salesCount ?? 0),
    });
  }
  return points;
}

function share(part: number, total: number) {
  return total > 0 ? `${Math.round((part / total) * 100)}%` : "—";
}

export function EstadisticasReport({ report, fromStr, toStr }: { report: StatsReport; fromStr: string; toStr: string }) {
  const peakHour = report.hourlySales.reduce<(typeof report.hourlySales)[number] | null>(
    (max, h) => (!max || h.revenue > max.revenue ? h : max),
    null
  );
  const peakLabel = peakHour ? `${String(peakHour.hour).padStart(2, "0")}:00` : null;
  const daily = dailyPoints(report, fromStr, toStr);
  const empty = report.totalSales === 0;
  const dailyTitle = daily.weekly ? "Ventas por semana" : "Ventas por día";
  const best = daily.points.reduce((max, p) => (p.value > max.value ? p : max), daily.points[0]);
  const bestText = best?.value > 0 ? `${daily.weekly ? "Mejor semana" : "Mejor día"}: ${best.label}, ${formatCurrency(best.value)}` : undefined;
  const peakText = peakHour ? `${formatCurrency(peakHour.revenue)} a las ${peakLabel}` : undefined;

  return (
    <>
      <h2 className="sr-only">Estadísticas</h2>
      <ReportStats className="md:grid-cols-[3fr_2fr_2fr_2fr]">
        <ReportStat main label="Vendido" value={formatCurrency(report.totalRevenue)} note="Sin propinas" />
        <ReportStat label="Ventas" value={report.totalSales} />
        <ReportStat label="Promedio" value={formatCurrency(report.averageTicket)} note="por venta" />
        <ReportStat
          className="max-md:col-span-2"
          label="Hora pico"
          value={peakLabel ?? "—"}
          note={peakHour ? `${formatCurrency(peakHour.revenue)} · ${salesText(peakHour.salesCount)}` : undefined}
        />
      </ReportStats>

      <ReportCard title={dailyTitle} aside={bestText}>
        <ColumnChart className="pt-5" points={empty ? [] : daily.points} label={dailyTitle} description={bestText} />
      </ReportCard>

      <ReportCard title="Ventas por hora" aside={peakText} note="Suma de todos los días del periodo.">
        <ColumnChart
          className="pt-5"
          points={hourlyPoints(report)}
          label="Ventas por hora"
          description={peakText && `Hora pico: ${peakText}`}
          highlightKey={peakHour ? String(peakHour.hour) : undefined}
          highlightLabel="Pico"
        />
      </ReportCard>

      <ReportCard title="Productos más vendidos" note="Por piezas vendidas.">
        <BarList
          label="Productos más vendidos"
          items={report.topProducts.map((p) => ({
            key: p.productVariantId,
            name: `${p.productName} ${p.variantName}`,
            value: p.quantitySold,
            figure: pluralize(p.quantitySold, "vendido"),
            detail: formatCurrency(p.revenue),
          }))}
        />
      </ReportCard>

      <div className="grid gap-4 lg:grid-cols-2">
        <ReportCard title="Por canal">
          <BarList
            label="Ventas por canal"
            items={report.channelSales.map((c) => ({
              key: c.orderType,
              name: orderTypeLabels[c.orderType] ?? c.orderType,
              value: c.revenue,
              detail: `${salesText(c.salesCount)} · ${share(c.revenue, report.totalRevenue)}`,
            }))}
          />
        </ReportCard>
        <ReportCard title="Por forma de pago" note="Un pago dividido cuenta en cada una.">
          <BarList
            label="Ventas por forma de pago"
            items={report.paymentMethodSales.map((m) => ({
              key: m.method,
              name: PAYMENT_METHOD_LABELS[m.method],
              value: m.revenue,
              detail: `${pluralize(m.payments, "pago")} · ${share(m.revenue, report.totalRevenue)}`,
            }))}
          />
        </ReportCard>
      </div>

      <ReportCard title="Por negocio">
        <BarList
          label="Ventas por negocio"
          items={
            empty
              ? []
              : report.businessUnitSales.map((u) => ({
                  key: u.unit,
                  name: BUSINESS_UNIT_LABELS[u.unit],
                  value: u.revenue,
                  detail: `${pluralize(u.tickets, "ticket")} · ${share(u.revenue, report.totalRevenue)}`,
                }))
          }
        />
        {!empty && (
          <p className="border-t border-border pt-3 text-base">
            Venta cruzada: <span className="font-semibold">{share(report.mixedTickets, report.totalSales)}</span>{" "}
            <span className="text-muted-foreground">
              de los tickets incluyen Cafetería y Pet Shop ({report.mixedTickets} de {report.totalSales})
            </span>
          </p>
        )}
      </ReportCard>

      <ReportCard title="Detalle de ventas">
        {report.sales.length === 0 ? (
          <p className="text-base text-muted-foreground">No hay ventas en este periodo.</p>
        ) : (
          <ScrollArea label="Detalle de ventas" className="max-h-96">
            <ul className={cn(reportListClass, "pr-2")}>
              {report.sales.map((sale) => (
                <li key={sale.id} className={reportRowClass}>
                  <span>
                    {formatDateTime(sale.createdAt)}{" "}
                    <span className="text-sm text-muted-foreground">{orderTypeLabels[sale.orderType] ?? sale.orderType}</span>
                  </span>
                  <span className="font-semibold tabular-nums">{formatCurrency(sale.total)}</span>
                </li>
              ))}
            </ul>
          </ScrollArea>
        )}
      </ReportCard>
    </>
  );
}
