import { Download } from "lucide-react";
import Link from "next/link";
import type { Employee } from "@prisma/client";
import { getSalesEmployees, getSalesPage, parseSalesParams, type SalesSearchParams } from "@/lib/sales";
import { methodsLabel, orderTypeLabel } from "@/lib/sale-labels";
import { PAYMENT_METHOD_LABELS } from "@/lib/settings-shared";
import { formatCurrency, pluralize } from "@/lib/utils";
import { formatDayHeading, formatShortDate, formatTime, zonedDateKey, zonedStartOfDay } from "@/lib/time";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { ModuleHeader } from "@/components/layout/module-screen";
import { PanelLink, RoutedSplit } from "@/components/layout/routed-split";
import { buttonVariants } from "@/components/ui/button";
import { SaleFilters } from "./sale-filters";
import { SalePanel } from "./sale-panel";

const METHODS = ["EFECTIVO", "TARJETA", "TRANSFERENCIA"] as const;

// Ventas del periodo con la elegida al lado. La usan /ventas (?venta=…) y
// /ventas/[saleId], que es la dirección a la que llevan los demás módulos.
export async function SalesScreen({
  employee,
  params,
  saleId,
}: {
  employee: Pick<Employee, "id" | "name">;
  params: SalesSearchParams;
  // La que pide la dirección; sin ella se muestra la primera de la lista.
  saleId: string | null;
}) {
  const { filters, query, swapped } = parseSalesParams(params);
  const fromStr = query.get("from")!;
  const toStr = query.get("to")!;
  const [employees, { rows, totalRows, pageCount, metrics }] = await Promise.all([getSalesEmployees(), getSalesPage(filters)]);

  // Solo los filtros que se eligieron: sin fechas la dirección queda en
  // /ventas y el periodo avanza con los días.
  const chosen = new URLSearchParams(query);
  if (!params.from) chosen.delete("from");
  if (!params.to) chosen.delete("to");
  const listParams = new URLSearchParams(chosen);
  if (filters.page > 1) listParams.set("page", String(filters.page));
  const href = (base: URLSearchParams, extra: Record<string, string> = {}) => {
    const next = new URLSearchParams(base);
    for (const [key, value] of Object.entries(extra)) next.set(key, value);
    return next.size ? `/ventas?${next}` : "/ventas";
  };

  const shownId = saleId ?? rows[0]?.id ?? null;
  const now = new Date();
  const days: { day: string; label: string; rows: typeof rows }[] = [];
  for (const row of rows) {
    const day = zonedDateKey(row.createdAt);
    const last = days[days.length - 1];
    if (last?.day === day) last.rows.push(row);
    else days.push({ day, label: formatDayHeading(row.createdAt, now), rows: [row] });
  }

  const exportHref = `/ventas/exportar?${query}`;
  const byMethod = METHODS.filter((m) => metrics.byMethod[m] !== 0).map((m) => `${PAYMENT_METHOD_LABELS[m]} ${formatCurrency(metrics.byMethod[m])}`);

  return (
    <AuthenticatedShell isAdmin employeeName={employee.name} contentClassName="overflow-hidden">
      <RoutedSplit
        opened={saleId !== null}
        closeHref={href(listParams)}
        panelLabel="Detalle de la venta"
        panel={shownId && <SalePanel key={shownId} saleId={shownId} employeeId={employee.id} />}
        header={
          <ModuleHeader
            title="Ventas"
            action={
              // <a> y no <Link>: es una descarga, no una navegación del router.
              <a href={exportHref} download className={buttonVariants({ variant: "outline", className: "min-h-11 max-md:hidden" })}>
                <Download className="h-4 w-4" aria-hidden="true" />
                Exportar CSV
              </a>
            }
          >
            <SaleFilters
              filtersQuery={chosen.toString()}
              values={{
                q: filters.q ?? "",
                status: filters.status ?? "",
                method: filters.method ?? "",
                employee: filters.employeeId ?? "",
                orderType: filters.orderType ?? "",
                from: fromStr,
                to: toStr,
              }}
              employees={employees}
              exportHref={exportHref}
            />
          </ModuleHeader>
        }
      >
        <div className="flex flex-col gap-4">
          {swapped && (
            <p role="status" data-testid="fechas-intercambiadas" className="rounded-2xl bg-card px-4 py-3 text-base">
              La fecha “Desde” era posterior a “Hasta”: se intercambiaron.
            </p>
          )}

          <section aria-label="Totales" className="flex flex-col gap-3">
            <div className="rounded-2xl bg-nav-active px-4 py-3 text-nav-active-foreground" data-testid="ventas-cobrado">
              <p className="text-base font-medium">Cobrado</p>
              <p className="break-words text-3xl font-bold tabular-nums tracking-tight lg:text-4xl">{formatCurrency(metrics.completedTotal)}</p>
              <p className="text-base">{[pluralize(metrics.completedCount, "venta"), ...byMethod].join(" · ")}</p>
              {metrics.tipsTotal > 0 && byMethod.length > 0 && <p className="text-sm">Las formas de pago incluyen propinas.</p>}
            </div>
            <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Metric label="Promedio" value={formatCurrency(metrics.averageTicket)} />
              <Metric label="Propinas" value={formatCurrency(metrics.tipsTotal)} />
              <Metric label="Descuentos" value={formatCurrency(metrics.discountTotal)} />
              <Metric
                label="Canceladas"
                value={formatCurrency(metrics.cancelledTotal)}
                hint={metrics.cancelledCount > 0 ? pluralize(metrics.cancelledCount, "venta") : undefined}
              />
              {metrics.returnedCount > 0 && (
                <Metric
                  label="Devoluciones"
                  value={formatCurrency(metrics.returnedTotal)}
                  hint={`Neto ${formatCurrency(metrics.completedTotal - metrics.returnedTotal)}`}
                />
              )}
              {metrics.byMethod.VALE !== 0 && <Metric label="Con vales" value={formatCurrency(metrics.byMethod.VALE)} />}
              {metrics.openCount > 0 && <Metric label="En espera" value={formatCurrency(metrics.openTotal)} hint={pluralize(metrics.openCount, "cuenta")} />}
            </dl>
          </section>

          <p className="px-1 text-sm text-muted-foreground" role="status" data-testid="ventas-total">
            {totalRows === 0 ? "Ninguna venta con estos filtros" : pluralize(totalRows, "venta")} · del {formatShortDate(zonedStartOfDay(fromStr))} al{" "}
            {formatShortDate(zonedStartOfDay(toStr))}
          </p>

          {days.map((group) => (
            <section key={group.day} aria-label={group.label}>
              <h2 className="px-1 pb-2 text-base font-semibold">{group.label}</h2>
              <ul className="divide-y divide-border overflow-hidden rounded-2xl bg-card">
                {group.rows.map((sale) => (
                  <li key={sale.id}>
                    <PanelLink href={href(listParams, { venta: sale.id })} selected={sale.id === shownId}>
                      <span className="min-w-0 flex-1">
                        <span className="block break-words text-base font-semibold leading-6">{sale.customerName ?? orderTypeLabel(sale)}</span>
                        <span className="block text-sm text-muted-foreground">
                          {[
                            formatTime(sale.createdAt, { hour: "numeric", minute: "2-digit" }),
                            sale.status === "CANCELADA" ? "Cancelada" : sale.status === "ABIERTA" ? "En espera" : methodsLabel(sale.methods),
                            sale.customerName && orderTypeLabel(sale),
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </span>
                      <span className="flex-shrink-0 text-right">
                        <span className={sale.status === "CANCELADA" ? "block text-base text-muted-foreground line-through" : "block text-base font-semibold tabular-nums"}>
                          {formatCurrency(sale.total)}
                        </span>
                        {sale.tipAmount > 0 && <span className="block text-sm text-muted-foreground">+ {formatCurrency(sale.tipAmount)} propina</span>}
                      </span>
                    </PanelLink>
                  </li>
                ))}
              </ul>
            </section>
          ))}

          {pageCount > 1 && (
            <nav aria-label="Paginación de ventas" className="flex flex-wrap items-center justify-between gap-2 text-base">
              {filters.page > 1 ? (
                <Link href={href(chosen, filters.page > 2 ? { page: String(filters.page - 1) } : {})} className={buttonVariants({ variant: "outline", className: "min-h-11" })}>
                  Más recientes
                </Link>
              ) : (
                <span />
              )}
              <span className="text-muted-foreground">
                Página {filters.page} de {pageCount}
              </span>
              {filters.page < pageCount ? (
                <Link href={href(chosen, { page: String(filters.page + 1) })} className={buttonVariants({ variant: "outline", className: "min-h-11" })}>
                  Más antiguas
                </Link>
              ) : (
                <span />
              )}
            </nav>
          )}
        </div>
      </RoutedSplit>
    </AuthenticatedShell>
  );
}

function Metric({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="flex min-w-0 flex-col rounded-2xl bg-card px-4 py-3">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="break-words text-xl font-semibold tabular-nums">{value}</dd>
      {hint && <dd className="text-sm text-muted-foreground">{hint}</dd>}
    </div>
  );
}
