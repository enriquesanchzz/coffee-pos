import type { ProfitReport } from "@/lib/reports";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DateRangePicker } from "./date-range-picker";
import { TriangleAlert } from "lucide-react";
import { formatCurrency, pluralize } from "@/lib/utils";

export function UtilidadReport({ report, fromStr, toStr }: { report: ProfitReport; fromStr: string; toStr: string }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Utilidad</h2>
        <DateRangePicker from={fromStr} to={toStr} view="utilidad" />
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
