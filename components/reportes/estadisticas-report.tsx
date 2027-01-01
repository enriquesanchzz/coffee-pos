import type { StatsReport } from "@/lib/reports";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatCard } from "@/components/ui/stat-card";
import { DateRangePicker } from "./date-range-picker";
import { BarList, ColumnChart, type ColumnPoint } from "./charts";
import { BUSINESS_UNIT_LABELS } from "@/lib/business-unit";
import { PAYMENT_METHOD_LABELS } from "@/lib/settings-shared";
import { formatCurrency, pluralize } from "@/lib/utils";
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
          label: shortDay.format(keyToDate(key)).replace(".", ""),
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
      label: shortDay.format(keyToDate(key)).replace(".", ""),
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

export function EstadisticasReport({
  report,
  fromStr,
  toStr,
}: {
  report: StatsReport;
  fromStr: string;
  toStr: string;
}) {
  const peakHour = report.hourlySales.reduce<(typeof report.hourlySales)[number] | null>(
    (max, h) => (!max || h.revenue > max.revenue ? h : max),
    null
  );
  const daily = dailyPoints(report, fromStr, toStr);
  const empty = report.totalSales === 0;
  const dailyTitle = daily.weekly ? "Ingresos por semana" : "Ingresos por día";

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Estadísticas</h2>
        <DateRangePicker from={fromStr} to={toStr} view="estadisticas" />
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Ingresos" value={formatCurrency(report.totalRevenue)} hint="sin propinas" />
        <StatCard label="Transacciones" value={report.totalSales} />
        <StatCard label="Ticket promedio" value={formatCurrency(report.averageTicket)} />
        <StatCard
          label="Hora pico"
          value={peakHour ? `${String(peakHour.hour).padStart(2, "0")}:00` : "—"}
          hint={peakHour ? `${formatCurrency(peakHour.revenue)} · ${salesText(peakHour.salesCount)}` : undefined}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle as="h3">{dailyTitle}</CardTitle>
        </CardHeader>
        <CardContent>
          <ColumnChart points={empty ? [] : daily.points} label={dailyTitle} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle as="h3">Ingresos por hora del día</CardTitle>
          <p className="text-sm text-muted-foreground">Suma de todos los días del periodo; la hora pico, resaltada.</p>
        </CardHeader>
        <CardContent>
          <ColumnChart
            points={hourlyPoints(report)}
            label="Ingresos por hora del día"
            highlightKey={peakHour ? String(peakHour.hour) : undefined}
            highlightLabel="Pico"
          />
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle as="h3">Productos más vendidos</CardTitle>
            <p className="text-sm text-muted-foreground">Por piezas vendidas.</p>
          </CardHeader>
          <CardContent>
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
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle as="h3">Ingresos por canal</CardTitle>
          </CardHeader>
          <CardContent>
            <BarList
              label="Ingresos por canal"
              items={report.channelSales.map((c) => ({
                key: c.orderType,
                name: orderTypeLabels[c.orderType] ?? c.orderType,
                value: c.revenue,
                detail: `${salesText(c.salesCount)} · ${share(c.revenue, report.totalRevenue)}`,
              }))}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle as="h3">Ingresos por método de pago</CardTitle>
            <p className="text-sm text-muted-foreground">Sin propinas; un pago dividido cuenta en cada método.</p>
          </CardHeader>
          <CardContent>
            <BarList
              label="Ingresos por método de pago"
              items={report.paymentMethodSales.map((m) => ({
                key: m.method,
                name: PAYMENT_METHOD_LABELS[m.method],
                value: m.revenue,
                detail: `${pluralize(m.payments, "pago")} · ${share(m.revenue, report.totalRevenue)}`,
              }))}
            />
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle as="h3">Ingresos por negocio</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <BarList
              label="Ingresos por negocio"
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
              <p className="border-t border-border pt-3 text-sm">
                Venta cruzada: <span className="font-semibold">{share(report.mixedTickets, report.totalSales)}</span>{" "}
                <span className="text-muted-foreground">
                  de los tickets incluyen Cafetería y Pet Shop ({report.mixedTickets} de {report.totalSales})
                </span>
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle as="h3">Detalle de ventas</CardTitle>
        </CardHeader>
        <CardContent className="flex max-h-96 flex-col gap-2 overflow-y-auto">
          {report.sales.length === 0 && <p className="text-sm text-muted-foreground">No hay ventas en este periodo.</p>}
          {report.sales.map((sale) => (
            <div key={sale.id} className="flex items-center justify-between text-sm">
              <p>{formatDateTime(sale.createdAt)}</p>
              <p className="text-xs text-muted-foreground">
                {orderTypeLabels[sale.orderType] ?? sale.orderType} · {formatCurrency(sale.total)}
              </p>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
