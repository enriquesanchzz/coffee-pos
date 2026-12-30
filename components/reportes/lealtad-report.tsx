import Link from "next/link";
import type { LoyaltyReport } from "@/lib/loyalty-report";
import { COUPON_KIND_LABELS } from "@/lib/loyalty-report";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatCard } from "@/components/ui/stat-card";
import { DateRangePicker } from "./date-range-picker";
import { cn, formatCurrency } from "@/lib/utils";

function pct(value: number | null) {
  return value === null ? "—" : `${value.toLocaleString("es-MX", { maximumFractionDigits: 2 })}%`;
}

function pts(value: number) {
  return `${value.toLocaleString("es-MX")} pts`;
}

// Reportes → Lealtad (lib/loyalty-report.ts).
export function LealtadReport({ report, fromStr, toStr }: { report: LoyaltyReport; fromStr: string; toStr: string }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="text-lg font-semibold">Lealtad</h2>
        <DateRangePicker from={fromStr} to={toStr} view="lealtad" />
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="lealtad-resumen">
        <StatCard label="Ventas totales" value={formatCurrency(report.salesTotal)} hint="sin propinas, menos devoluciones" />
        <StatCard
          label="Costo de recompensas"
          value={formatCurrency(report.rewardsCost)}
          hint={`${pct(report.rewardsPercent)} de las ventas`}
        />
        <StatCard
          label="Puntos generados"
          value={pts(report.pointsGenerated)}
          hint={formatCurrency(report.pointsGeneratedValue)}
        />
        <StatCard label="Puntos canjeados" value={pts(report.pointsRedeemed)} hint={formatCurrency(report.pointsRedeemedValue)} />
        <StatCard
          label="Puntos pendientes (hoy)"
          value={formatCurrency(report.pendingValue)}
          hint={`${pts(report.pendingPoints)} · ${report.pendingCustomers} ${report.pendingCustomers === 1 ? "cliente" : "clientes"}`}
        />
        <StatCard label="Cupones emitidos" value={report.couponsIssued} />
        <StatCard label="Cupones usados" value={report.couponsUsed} hint={formatCurrency(report.couponsCost)} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Presupuesto de recompensas</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          <div className="overflow-x-auto">
            <table className="w-full text-sm" data-testid="lealtad-presupuesto">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th className="py-2 pr-3 font-medium">Concepto</th>
                  <th className="py-2 pr-3 text-right font-medium">Costo</th>
                  <th className="py-2 pr-3 text-right font-medium">% de ventas</th>
                  <th className="py-2 pr-3 text-right font-medium">Presupuesto</th>
                  <th className="py-2 text-right font-medium">Disponible</th>
                </tr>
              </thead>
              <tbody>
                {report.budget.map((row) => (
                  <tr key={row.key} className={cn("border-b last:border-0", row.key === "total" && "font-semibold")}>
                    <td className="py-2 pr-3">{row.label}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{formatCurrency(row.amount)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{pct(row.percent)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">
                      {pct(row.target)} · {formatCurrency(row.targetAmount)}
                    </td>
                    <td className={cn("py-2 text-right tabular-nums", row.over && "text-destructive")}>
                      {row.over ? `Excedido ${formatCurrency(row.amount - row.targetAmount)}` : formatCurrency(row.targetAmount - row.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted-foreground">
            Puntos generados: lo que vale lo que ganaron los clientes en el periodo. Bienvenida, cumpleaños y niveles: lo que se
            descontó con esos cupones. Es un indicador: no quita ni bloquea recompensas. Los porcentajes se cambian en{" "}
            <Link href="/clientes/lealtad" className="underline">
              Clientes → Lealtad
            </Link>
            .
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Cupones del programa</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm" data-testid="lealtad-cupones">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th className="py-2 pr-3 font-medium">Tipo</th>
                  <th className="py-2 pr-3 text-right font-medium">Emitidos</th>
                  <th className="py-2 pr-3 text-right font-medium">Usados</th>
                  <th className="py-2 text-right font-medium">Descuento</th>
                </tr>
              </thead>
              <tbody>
                {report.coupons.map((c) => (
                  <tr key={c.kind} className="border-b last:border-0">
                    <td className="py-2 pr-3">{COUPON_KIND_LABELS[c.kind]}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{c.issued}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{c.used}</td>
                    <td className="py-2 text-right tabular-nums">{formatCurrency(c.cost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
