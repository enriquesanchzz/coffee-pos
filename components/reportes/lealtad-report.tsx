import Link from "next/link";
import type { LoyaltyReport } from "@/lib/loyalty-report";
import { COUPON_KIND_LABELS } from "@/lib/loyalty-report";
import { cn, formatCurrency, pluralize } from "@/lib/utils";
import { ReportCard, ReportStat, ReportStats, ScrollArea } from "./report-parts";

function pct(value: number | null) {
  return value === null ? "—" : `${value.toLocaleString("es-MX", { maximumFractionDigits: 2 })}%`;
}

function pts(value: number) {
  return `${value.toLocaleString("es-MX")} pts`;
}

// Reportes → Lealtad (lib/loyalty-report.ts).
export function LealtadReport({ report }: { report: LoyaltyReport }) {
  return (
    <>
      <h2 className="sr-only">Lealtad</h2>
      <ReportStats testId="lealtad-resumen" className="lg:grid-cols-4">
        <ReportStat
          main
          className="lg:col-span-2"
          label="Costo de recompensas"
          value={formatCurrency(report.rewardsCost)}
          note={`${pct(report.rewardsPercent)} de las ventas`}
        />
        <ReportStat label="Ventas totales" value={formatCurrency(report.salesTotal)} note="sin propinas, menos devoluciones" />
        <ReportStat
          label="Puntos pendientes hoy"
          value={formatCurrency(report.pendingValue)}
          note={`${pts(report.pendingPoints)} · ${pluralize(report.pendingCustomers, "cliente")}`}
        />
        <ReportStat label="Puntos generados" value={pts(report.pointsGenerated)} note={formatCurrency(report.pointsGeneratedValue)} />
        <ReportStat label="Puntos canjeados" value={pts(report.pointsRedeemed)} note={formatCurrency(report.pointsRedeemedValue)} />
        <ReportStat label="Cupones emitidos" value={report.couponsIssued} />
        <ReportStat label="Cupones usados" value={report.couponsUsed} note={formatCurrency(report.couponsCost)} />
      </ReportStats>

      <ReportCard title="Presupuesto de recompensas">
          <ScrollArea label="Presupuesto de recompensas">
            <table className="w-full text-base" data-testid="lealtad-presupuesto">
              <thead>
                <tr className="border-b border-border text-left text-sm text-muted-foreground">
                  <th className="py-2 pr-3 font-medium">Concepto</th>
                  <th className="py-2 pr-3 text-right font-medium">Costo</th>
                  <th className="py-2 pr-3 text-right font-medium">% de ventas</th>
                  <th className="py-2 pr-3 text-right font-medium">Presupuesto</th>
                  <th className="py-2 text-right font-medium">Disponible</th>
                </tr>
              </thead>
              <tbody>
                {report.budget.map((row) => (
                  <tr key={row.key} className={cn("border-b border-border last:border-0", row.key === "total" && "font-semibold")}>
                    <td className="py-2 pr-3">{row.label}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{formatCurrency(row.amount)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{pct(row.percent)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">
                      {pct(row.target)} · {formatCurrency(row.targetAmount)}
                    </td>
                    <td className={cn("whitespace-nowrap py-2 text-right tabular-nums", row.over && "text-destructive")}>
                      {row.over ? `Excedido ${formatCurrency(row.amount - row.targetAmount)}` : formatCurrency(row.targetAmount - row.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollArea>
          <p className="text-sm text-muted-foreground">
            Puntos generados: lo que vale lo que ganaron los clientes en el periodo. Bienvenida, cumpleaños y niveles: lo que se
            descontó con esos cupones. Es un indicador: no quita ni bloquea recompensas. Los porcentajes se cambian en{" "}
            <Link href="/clientes/lealtad" className="underline">
              Clientes → Lealtad
            </Link>
            .
          </p>
      </ReportCard>

      <ReportCard title="Cupones del programa">
          <ScrollArea label="Cupones del programa">
            <table className="w-full text-base" data-testid="lealtad-cupones">
              <thead>
                <tr className="border-b border-border text-left text-sm text-muted-foreground">
                  <th className="py-2 pr-3 font-medium">Tipo</th>
                  <th className="py-2 pr-3 text-right font-medium">Emitidos</th>
                  <th className="py-2 pr-3 text-right font-medium">Usados</th>
                  <th className="py-2 text-right font-medium">Descuento</th>
                </tr>
              </thead>
              <tbody>
                {report.coupons.map((c) => (
                  <tr key={c.kind} className="border-b border-border last:border-0">
                    <td className="py-2 pr-3">{COUPON_KIND_LABELS[c.kind]}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{c.issued}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{c.used}</td>
                    <td className="py-2 text-right tabular-nums">{formatCurrency(c.cost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollArea>
      </ReportCard>
    </>
  );
}
