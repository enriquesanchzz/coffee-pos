import Link from "next/link";
import type { ProfitReport } from "@/lib/reports";
import type { ExpenseTotals } from "@/lib/expenses";
import { EXPENSE_CATEGORY_LABELS, netProfit } from "@/lib/expense-shared";
import { cn, formatCurrency, pluralize } from "@/lib/utils";
import { BarList } from "./charts";
import { ReportCard, ReportNotice, ReportStat, ReportStats, reportLinkClass, reportListClass, reportRowClass } from "./report-parts";

// Los costos se registran con el proveedor del insumo o del artículo.
const COSTS_HREF = "/compras/proveedores";

const inlineLink = "text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground";

export function UtilidadReport({ report, expenses }: { report: ProfitReport; expenses: ExpenseTotals }) {
  // Utilidad neta = margen de lo vendido con costo − gastos de operación.
  const net = netProfit({ revenue: report.costedRevenue, cogs: report.cogs, expenses: expenses.total });
  const missing = report.uncosted.length;
  return (
    <>
      <h2 className="sr-only">Utilidad</h2>
      {missing > 0 && (
        <ReportNotice
          testId="aviso-sin-costo"
          action={
            <Link href={COSTS_HREF} className={reportLinkClass}>
              Registrar costos
            </Link>
          }
        >
          {missing === 1 ? "Falta el costo de 1 producto" : `Faltan costos de ${missing} productos`}. La utilidad real puede ser mayor.
        </ReportNotice>
      )}

      <ReportStats className="md:grid-cols-[3fr_2fr]">
        <ReportStat
          main
          label="Utilidad neta"
          value={formatCurrency(net.netProfit)}
          note={report.costedRevenue > 0 ? `${net.netMarginPct.toFixed(1)}% de lo vendido con costo` : undefined}
        />
        <ReportStat
          className="max-md:col-span-2"
          label="Vendido sin IVA"
          testId="utilidad-ingresos"
          value={formatCurrency(report.revenue)}
          note={report.taxTotal > 0 ? `IVA ${formatCurrency(report.taxTotal)}` : undefined}
        />
      </ReportStats>

      <ReportCard title="De la venta a la utilidad" testId="utilidad-neta">
        <dl className={cn("-mt-1", reportListClass)}>
          <Step label="Vendido sin IVA" value={formatCurrency(report.revenue)} />
          {missing > 0 && <Step label="Vendido sin costo registrado" value={`−${formatCurrency(report.uncostedRevenue)}`} testId="utilidad-sin-costo" />}
          <Step label="Costo de lo vendido" value={`−${formatCurrency(report.cogs)}`} testId="utilidad-costo" />
          <Step
            label={
              <>
                Margen{" "}
                <span className="text-sm text-muted-foreground" data-testid="utilidad-margen-pct">
                  {report.marginPct.toFixed(1)}%
                </span>
              </>
            }
            value={formatCurrency(report.margin)}
            testId="utilidad-margen"
            strong
          />
          <Step
            label={
              <>
                Gastos{" "}
                <Link href="/compras/gastos" className={inlineLink}>
                  {expenses.total > 0 ? "Ver gastos" : "Registrar gastos"}
                </Link>
                {expenses.byCategory.length > 0 && (
                  <span className="block text-sm text-muted-foreground">
                    {expenses.byCategory.map((c) => `${EXPENSE_CATEGORY_LABELS[c.category]}: ${formatCurrency(c.total)}`).join(" · ")}
                  </span>
                )}
              </>
            }
            value={`−${formatCurrency(expenses.total)}`}
            testId="utilidad-gastos"
          />
          <Step label="Utilidad neta" value={formatCurrency(net.netProfit)} testId="utilidad-neta-monto" strong />
        </dl>
      </ReportCard>

      <ReportCard title="Ganancia por producto" testId="con-costo">
        <BarList
          label="Ganancia por producto"
          emptyText={missing > 0 ? "Ningún producto vendido tiene costo registrado." : "No hay ventas en este periodo."}
          items={report.lines.map((line) => ({
            key: line.productVariantId,
            name: `${line.productName} ${line.variantName}`,
            value: line.margin,
            detail: `${line.marginPct.toFixed(1)}% de margen · ${pluralize(line.quantitySold, "vendido")} · ingresos ${formatCurrency(line.revenue)} · costo ${formatCurrency(line.cogs)}`,
          }))}
        />
      </ReportCard>

      {missing > 0 && (
        <ReportCard title="Sin costo registrado" note="Lo que dejaron, sin IVA. No entra en la utilidad." testId="sin-costo">
          <ul className={reportListClass}>
            {report.uncosted.map((line) => (
              <li key={line.productVariantId} className={reportRowClass}>
                <span className="min-w-0 break-words">
                  {line.productName} {line.variantName} <span className="text-sm text-muted-foreground">{pluralize(line.quantitySold, "vendido")}</span>
                </span>
                <span className="font-semibold tabular-nums">{formatCurrency(line.revenue)}</span>
              </li>
            ))}
          </ul>
        </ReportCard>
      )}
    </>
  );
}

function Step({ label, value, strong = false, testId }: { label: React.ReactNode; value: string; strong?: boolean; testId?: string }) {
  return (
    <div className={cn(reportRowClass, strong && "font-semibold")}>
      <dt className="min-w-0">{label}</dt>
      <dd className="flex-shrink-0 tabular-nums" data-testid={testId}>
        {value}
      </dd>
    </div>
  );
}
