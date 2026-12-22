import Link from "next/link";
import type { ProfitReport } from "@/lib/reports";
import type { ExpenseTotals } from "@/lib/expenses";
import { EXPENSE_CATEGORY_LABELS, monthRange, netProfit, shiftMonth } from "@/lib/expense-shared";
import { zonedDateKey } from "@/lib/time";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DateRangePicker } from "./date-range-picker";
import { TriangleAlert } from "lucide-react";
import { formatCurrency, pluralize } from "@/lib/utils";

export function UtilidadReport({
  report,
  expenses,
  fromStr,
  toStr,
}: {
  report: ProfitReport;
  expenses: ExpenseTotals;
  fromStr: string;
  toStr: string;
}) {
  // Utilidad neta = margen de lo vendido con costo − gastos de operación.
  const net = netProfit({ revenue: report.costedRevenue, cogs: report.cogs, expenses: expenses.total });
  // Los gastos son mensuales (renta, sueldos): atajos a meses completos.
  const today = zonedDateKey(new Date());
  const thisMonth = monthRange(today.slice(0, 7));
  const lastMonth = monthRange(shiftMonth(today.slice(0, 7), -1));
  const shortcuts = [
    { label: "Este mes", from: thisMonth.from, to: today },
    { label: "Mes pasado", from: lastMonth.from, to: lastMonth.to },
  ];
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Utilidad</h2>
        <div className="flex flex-wrap items-end gap-2">
          {shortcuts.map((r) => (
            <Link
              key={r.label}
              href={`/reportes?view=utilidad&from=${r.from}&to=${r.to}`}
              aria-current={r.from === fromStr && r.to === toStr ? "page" : undefined}
              className={buttonVariants({
                variant: r.from === fromStr && r.to === toStr ? "default" : "outline",
                size: "sm",
              })}
            >
              {r.label}
            </Link>
          ))}
          <DateRangePicker key={`${fromStr}-${toStr}`} from={fromStr} to={toStr} view="utilidad" />
        </div>
      </div>

      <Card>
        <CardContent className="grid grid-cols-2 gap-4 pt-4 text-sm sm:grid-cols-4">
          <div>
            <p className="text-muted-foreground">Ingresos sin IVA</p>
            <p className="text-lg font-semibold" data-testid="utilidad-ingresos">{formatCurrency(report.revenue)}</p>
            {report.taxTotal > 0 && (
              <p className="text-xs text-muted-foreground">IVA aparte: {formatCurrency(report.taxTotal)}</p>
            )}
          </div>
          <div>
            <p className="text-muted-foreground">Costo (COGS)</p>
            <p className="text-lg font-semibold">{formatCurrency(report.cogs)}</p>
          </div>
          <div>
            <p className="text-muted-foreground">Margen</p>
            <p className="text-lg font-semibold" data-testid="utilidad-margen">{formatCurrency(report.margin)}</p>
          </div>
          <div>
            <p className="text-muted-foreground">Margen %</p>
            <p className="text-lg font-semibold" data-testid="utilidad-margen-pct">{report.marginPct.toFixed(1)}%</p>
            {report.uncosted.length > 0 && (
              <p className="text-xs text-muted-foreground">sobre {formatCurrency(report.costedRevenue)} con costo</p>
            )}
          </div>
        </CardContent>
      </Card>

      <Card data-testid="utilidad-neta">
        <CardHeader>
          <CardTitle as="h3">Utilidad neta</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 text-sm">
          <dl className="flex flex-col gap-1">
            <div className="flex justify-between">
              <dt>Margen de lo vendido</dt>
              <dd className="tabular-nums">{formatCurrency(net.grossProfit)}</dd>
            </div>
            <div className="flex justify-between">
              <dt>
                Gastos de operación{" "}
                <Link href="/compras/gastos" className="text-xs text-primary underline-offset-2 hover:underline">
                  (ver gastos)
                </Link>
              </dt>
              <dd className="tabular-nums" data-testid="utilidad-gastos">
                −{formatCurrency(expenses.total)}
              </dd>
            </div>
            <div className="flex justify-between border-t border-border pt-1 text-base font-semibold">
              <dt>Utilidad neta</dt>
              <dd className={net.netProfit < 0 ? "text-destructive tabular-nums" : "tabular-nums"} data-testid="utilidad-neta-monto">
                {formatCurrency(net.netProfit)}
              </dd>
            </div>
          </dl>
          {report.costedRevenue > 0 && (
            <p className="-mt-2 text-right text-xs text-muted-foreground">{net.netMarginPct.toFixed(1)}% de los ingresos con costo</p>
          )}
          {expenses.byCategory.length > 0 ? (
            <div className="flex flex-wrap gap-2 text-xs">
              {expenses.byCategory.map((c) => (
                <span key={c.category} className="rounded-md bg-muted px-2 py-1">
                  {EXPENSE_CATEGORY_LABELS[c.category]}: {formatCurrency(c.total)}
                </span>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              Sin gastos en este periodo. Regístralos en{" "}
              <Link href="/compras/gastos" className="text-primary underline-offset-2 hover:underline">
                Compras → Gastos
              </Link>{" "}
              (renta, sueldos, servicios…).
            </p>
          )}
        </CardContent>
      </Card>

      {report.uncosted.length > 0 && (
        <div
          role="note"
          data-testid="aviso-sin-costo"
          className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100"
        >
          <TriangleAlert aria-hidden="true" className="mt-0.5 h-4 w-4 flex-shrink-0" />
          <p>
            {pluralize(report.uncosted.length, "producto")} sin costo registrado ({formatCurrency(report.uncostedRevenue)} de
            ingresos) no {report.uncosted.length === 1 ? "entra" : "entran"} en el margen. Registra su costo en Compras
            (proveedor del insumo o del artículo) para incluirlos.
          </p>
        </div>
      )}

      <Card data-testid="con-costo">
        <CardHeader>
          <CardTitle as="h3">Por producto</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {report.lines.length === 0 && <p className="text-sm text-muted-foreground">No hay ventas en este periodo.</p>}
          {report.lines.map((line) => (
            <div
              key={line.productVariantId}
              className="flex items-center justify-between border-b border-border pb-2 text-sm last:border-0"
            >
              <div>
                <p>
                  {line.productName} {line.variantName}
                </p>
                <p className="text-xs text-muted-foreground">
                  {pluralize(line.quantitySold, "vendido")} · ingresos {formatCurrency(line.revenue)} · costo {formatCurrency(line.cogs)}
                </p>
              </div>
              <div className="text-right">
                <p>{formatCurrency(line.margin)}</p>
                <p className="text-xs text-muted-foreground">{line.marginPct.toFixed(1)}% margen</p>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      {report.uncosted.length > 0 && (
        <Card data-testid="sin-costo">
          <CardHeader>
            <CardTitle as="h3">Sin costo registrado</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {report.uncosted.map((line) => (
              <div
                key={line.productVariantId}
                className="flex items-center justify-between border-b border-border pb-2 text-sm last:border-0"
              >
                <div>
                  <p>
                    {line.productName} {line.variantName}
                  </p>
                  <p className="text-xs text-muted-foreground">{pluralize(line.quantitySold, "vendido")}</p>
                </div>
                <div className="text-right">
                  <p>{formatCurrency(line.revenue)}</p>
                  <p className="text-xs text-muted-foreground">ingresos sin IVA</p>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
