import type { InventoryReport } from "@/lib/reports";
import { formatCurrency, formatUnitCost, pluralize } from "@/lib/utils";
import { ReportCard, ReportStat, ReportStats, reportListClass, reportRowClass } from "./report-parts";

const movementTypeLabels: Record<string, string> = {
  VENTA: "Venta",
  COMPRA: "Compra",
  TRANSFERENCIA_ENTRADA: "Transferencia (entrada)",
  TRANSFERENCIA_SALIDA: "Transferencia (salida)",
  MERMA: "Merma",
  AJUSTE_MANUAL: "Ajuste manual",
  MUESTRA_GRATIS: "Muestra gratis",
  CONTEO_FISICO_AJUSTE: "Ajuste por conteo físico",
};

export function InventarioReport({ report }: { report: InventoryReport }) {
  return (
    <>
      <h2 className="sr-only">Inventario</h2>
      <ReportStats className="md:grid-cols-1">
        <ReportStat main label="Valor del inventario hoy" value={formatCurrency(report.totalValue)} />
      </ReportStats>

      <ReportCard title="Movimientos del periodo">
        {report.movementSummary.length === 0 ? (
          <p className="text-base text-muted-foreground">Sin movimientos en este periodo.</p>
        ) : (
          <ul className={reportListClass}>
            {report.movementSummary.map((movement) => (
              <li key={movement.type} className={reportRowClass}>
                <span>{movementTypeLabels[movement.type] ?? movement.type}</span>
                <span className="text-right">
                  <span className="block font-semibold tabular-nums">{pluralize(movement.count, "movimiento")}</span>
                  <span className="block text-sm text-muted-foreground">cantidad neta {movement.totalQuantity}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </ReportCard>

      <ReportCard title="Valor por artículo">
        <ul className={reportListClass}>
          {report.items.map((item) => (
            <li key={item.ingredientId} className={reportRowClass}>
              <span className="min-w-0 break-words">{item.name}</span>
              <span className="text-right">
                <span className="block font-semibold tabular-nums">{formatCurrency(item.value)}</span>
                <span className="block text-sm text-muted-foreground">
                  {item.quantity} × {formatUnitCost(item.unitCost)}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </ReportCard>
    </>
  );
}
