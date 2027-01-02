import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { redirect } from "next/navigation";
import { getCurrentEmployee, resolveRoleName } from "@/lib/session";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { countOrders, countPaymentsToWatch } from "@/lib/online-store";
import { addDaysToKey } from "@/lib/time";
import { cn, formatCurrency, pluralize } from "@/lib/utils";
import { todayKey } from "@/lib/delivery-schedule";
import { DELIVERY_HORIZON_DAYS, ROUTE_SHEET_HREF, formatDeliveryDate, formatTimeSlot, isDateKey } from "@/lib/delivery-schedule-shared";
import { getRouteSheet, type RouteStop } from "@/lib/route-sheet";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { alertTextClass, roundButtonClass } from "@/components/layout/module-classes";
import { EmptyState, ModuleHeader } from "@/components/layout/module-screen";
import { OrderTabs } from "@/components/pedidos/order-tabs";
import { PrintButton } from "@/components/pedidos/print-button";
import { buttonVariants } from "@/components/ui/button";
import { zoneLabel } from "@/lib/delivery-zones-shared";

export const metadata: Metadata = { title: "Hoja de ruta" };

// Hoja de ruta (entregas programadas, lib/delivery-schedule-shared.ts): los
// pedidos con envío de un día, por zona, con lo que hay que cobrar. Se
// imprime para el repartidor.
export default async function HojaDeRutaPage({ searchParams }: { searchParams: Promise<{ fecha?: string }> }) {
  const employee = await getCurrentEmployee();
  if (!employee) redirect("/");
  const isAdmin = resolveRoleName(employee, DEFAULT_BRANCH_ID) === "ADMINISTRADOR";
  const today = todayKey();
  const { fecha } = await searchParams;
  // Hacia atrás sin límite (consulta); hacia adelante, el horizonte de fechas.
  const date = isDateKey(fecha) && fecha <= addDaysToKey(today, DELIVERY_HORIZON_DAYS) ? fecha : today;
  const [{ groups, overdue, undated }, counts, payments] = await Promise.all([getRouteSheet(date, today), countOrders(), countPaymentsToWatch()]);
  const stops = groups.reduce((n, g) => n + g.stops.length, 0);
  const toCollect = groups.reduce((n, g) => n + g.toCollect, 0);
  const prev = addDaysToKey(date, -1);
  const next = addDaysToKey(date, 1);
  const canNext = next <= addDaysToKey(today, DELIVERY_HORIZON_DAYS);

  const nothing = stops === 0 && overdue.length === 0 && undated.length === 0;

  return (
    <AuthenticatedShell isAdmin={isAdmin} employeeName={employee.name} contentClassName="overflow-hidden">
      <div className="flex h-full flex-col">
        <ModuleHeader title="Pedidos en línea">
          <div className="print:hidden">
            <OrderTabs active={ROUTE_SHEET_HREF} open={counts.abiertos} payments={payments} />
          </div>
        </ModuleHeader>
        <div className="flex min-h-0 w-full flex-1 flex-col gap-4 overflow-y-auto px-4 pb-6 pt-1 md:px-6 print:overflow-visible print:p-0">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex min-w-0 basis-full items-center gap-3 sm:flex-1">
              <Link href={`${ROUTE_SHEET_HREF}?fecha=${prev}`} aria-label="Día anterior" className={cn(roundButtonClass, "print:hidden")}>
                <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              </Link>
              <div className="min-w-0 flex-1 sm:flex-none">
                <h2 className="text-lg font-semibold leading-6 print:text-xl" data-testid="ruta-fecha">
                  <span className="sr-only print:not-sr-only">Hoja de ruta: </span>
                  <span className="inline-block first-letter:uppercase print:first-letter:normal-case">{formatDeliveryDate(date, today)}</span>
                </h2>
                <p className="text-base text-muted-foreground print:text-sm">
                  {stops === 0 ? "Sin entregas programadas." : `${pluralize(stops, "entrega")} · ${formatCurrency(toCollect)} por cobrar`}
                </p>
              </div>
              {canNext && (
                <Link href={`${ROUTE_SHEET_HREF}?fecha=${next}`} aria-label="Día siguiente" className={cn(roundButtonClass, "print:hidden")}>
                  <ChevronRight className="h-5 w-5" aria-hidden="true" />
                </Link>
              )}
            </div>
            <div className="flex gap-2 print:hidden">
              {date !== today && (
                <Link href={ROUTE_SHEET_HREF} className={buttonVariants({ variant: "outline", className: "h-12 rounded-2xl bg-card text-base" })}>
                  Hoy
                </Link>
              )}
              <PrintButton className="h-12 rounded-2xl bg-card text-base" />
            </div>
          </div>

          {nothing && (
            <div className="m-auto print:hidden">
              <EmptyState title="Todo al día" text="Los pedidos de la tienda aparecen aquí solos." />
            </div>
          )}

          {groups.map((group) => (
            <section key={group.zone} aria-label={zoneLabel(group.zone)} className={cn(sectionClass, "print:gap-2 print:rounded-none print:bg-transparent print:p-0")}>
              <h3 className="flex justify-between gap-2 border-b border-border pb-2 font-semibold print:pb-1">
                <span>{zoneLabel(group.zone)}</span>
                <span className="tabular-nums text-muted-foreground">
                  {group.stops.length} · {formatCurrency(group.toCollect)}
                </span>
              </h3>
              <StopList stops={group.stops} />
            </section>
          ))}

          {overdue.length > 0 && (
            <section aria-label="Pendientes de días anteriores" className={cn(sectionClass, "print:hidden")}>
              <h3 className="border-b border-border pb-2 font-semibold"><span className={cn(alertTextClass, "font-semibold")}>Pendientes de días anteriores</span></h3>
              <p className="pt-2 text-base text-muted-foreground">Cámbiales el día en Por atender o márcalos como no entregados.</p>
              <StopList stops={overdue} showDate today={today} />
            </section>
          )}
          {undated.length > 0 && (
            <section aria-label="Sin fecha de entrega" className={cn(sectionClass, "print:hidden")}>
              <h3 className="border-b border-border pb-2 font-semibold">Sin fecha de entrega</h3>
              <p className="pt-2 text-base text-muted-foreground">De zonas sin días de reparto: se entregan en cuanto están listos.</p>
              <StopList stops={undated} />
            </section>
          )}
        </div>
      </div>
    </AuthenticatedShell>
  );
}

const sectionClass = "flex flex-shrink-0 flex-col rounded-2xl bg-card px-4 py-3 print:break-inside-avoid";

function StopList({ stops, showDate, today }: { stops: RouteStop[]; showDate?: boolean; today?: string }) {
  return (
    <ol className="flex flex-col divide-y divide-border print:gap-2">
      {stops.map((stop, i) => (
        <li key={stop.id} className="flex gap-3 py-3 text-base print:break-inside-avoid print:rounded-md print:!border print:border-border print:p-3 print:text-sm" data-testid="ruta-parada">
          <span className="w-6 flex-shrink-0 font-semibold tabular-nums text-muted-foreground">{i + 1}.</span>
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap justify-between gap-2">
              <span className="font-semibold">
                {stop.folio} · {stop.name}
              </span>
              <span className="font-semibold tabular-nums">{stop.due > 0 ? `Cobrar ${formatCurrency(stop.due)}` : "Ya pagó en línea"}</span>
            </p>
            {stop.deliveryTime && <p className="font-semibold">De {formatTimeSlot(stop.deliveryTime)}</p>}
            <p className="break-words">{stop.address}</p>
            <p className="text-muted-foreground">
              Tel. {stop.phone} · {stop.status === "LISTO" ? "Listo" : "Por preparar"}
              {stop.items.length > 0 &&
                ` · ${stop.items.reduce((n, item) => n + item.quantity, 0)} ${
                  stop.items.reduce((n, item) => n + item.quantity, 0) === 1 ? "pieza" : "piezas"
                }`}
            </p>
            {showDate && stop.deliveryDate && <p className={cn(alertTextClass, "mt-1 print:mt-0")}>Era para el {formatDeliveryDate(stop.deliveryDate, today)}</p>}
            {stop.deliveryFailedAt && (
              <p className={cn(alertTextClass, "mt-1 print:mt-0")}>No se pudo entregar{stop.deliveryFailReason ? `: ${stop.deliveryFailReason}` : ""}</p>
            )}
            {stop.notes && <p className="text-muted-foreground">Nota: {stop.notes}</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}
