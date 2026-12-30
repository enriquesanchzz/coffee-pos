import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentEmployee, resolveRoleName } from "@/lib/session";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { countOrders } from "@/lib/online-store";
import { addDaysToKey } from "@/lib/time";
import { formatCurrency } from "@/lib/utils";
import { todayKey } from "@/lib/delivery-schedule";
import { DELIVERY_HORIZON_DAYS, ROUTE_SHEET_HREF, formatDeliveryDate, isDateKey } from "@/lib/delivery-schedule-shared";
import { getRouteSheet, type RouteStop } from "@/lib/route-sheet";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { SectionLayout, SectionLinksNav } from "@/components/layout/section-nav";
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
  const [{ groups, overdue, undated }, counts] = await Promise.all([getRouteSheet(date, today), countOrders()]);
  const stops = groups.reduce((n, g) => n + g.stops.length, 0);
  const toCollect = groups.reduce((n, g) => n + g.toCollect, 0);
  const prev = addDaysToKey(date, -1);
  const next = addDaysToKey(date, 1);
  const canNext = next <= addDaysToKey(today, DELIVERY_HORIZON_DAYS);

  const sections = [
    { href: "/pedidos?estado=abiertos", label: `Por atender (${counts.abiertos})` },
    { href: "/pedidos?estado=entregados", label: "Entregados" },
    { href: "/pedidos?estado=cancelados", label: "Cancelados" },
    { href: ROUTE_SHEET_HREF, label: "Hoja de ruta" },
  ];

  return (
    <AuthenticatedShell isAdmin={isAdmin} employeeName={employee.name} contentClassName="overflow-hidden">
      <SectionLayout
        title="Pedidos en línea"
        description="Entregas a domicilio por día y por zona."
        nav={<SectionLinksNav label="Estado de los pedidos" sections={sections} active={ROUTE_SHEET_HREF} />}
      >
        <div className="mx-auto flex max-w-3xl flex-col gap-4 p-4 sm:p-6 print:max-w-none print:p-0">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-xl font-semibold first-letter:uppercase" data-testid="ruta-fecha">
                Hoja de ruta: {formatDeliveryDate(date, today)}
              </h2>
              <p className="text-sm text-muted-foreground">
                {stops === 0
                  ? "Sin entregas programadas."
                  : `${stops} ${stops === 1 ? "entrega" : "entregas"} · ${formatCurrency(toCollect)} por cobrar`}
              </p>
            </div>
            <div className="flex flex-wrap gap-2 print:hidden">
              <Link href={`${ROUTE_SHEET_HREF}?fecha=${prev}`} className={buttonVariants({ variant: "outline", className: "h-11" })}>
                ← Día anterior
              </Link>
              {date !== today && (
                <Link href={ROUTE_SHEET_HREF} className={buttonVariants({ variant: "outline", className: "h-11" })}>
                  Hoy
                </Link>
              )}
              {canNext && (
                <Link href={`${ROUTE_SHEET_HREF}?fecha=${next}`} className={buttonVariants({ variant: "outline", className: "h-11" })}>
                  Día siguiente →
                </Link>
              )}
              <PrintButton />
            </div>
          </div>

          {groups.map((group) => (
            <section key={group.zone} aria-label={zoneLabel(group.zone)} className="flex flex-col gap-2 print:break-inside-avoid">
              <h3 className="flex justify-between gap-2 border-b border-border pb-1 font-semibold">
                <span>{zoneLabel(group.zone)}</span>
                <span className="tabular-nums text-muted-foreground">
                  {group.stops.length} · {formatCurrency(group.toCollect)}
                </span>
              </h3>
              <StopList stops={group.stops} />
            </section>
          ))}

          {overdue.length > 0 && (
            <section aria-label="Pendientes de días anteriores" className="flex flex-col gap-2 print:hidden">
              <h3 className="border-b border-border pb-1 font-semibold text-destructive">Pendientes de días anteriores</h3>
              <p className="text-sm text-muted-foreground">Reprográmalos en Por atender o márcalos como no entregados.</p>
              <StopList stops={overdue} showDate today={today} />
            </section>
          )}
          {undated.length > 0 && (
            <section aria-label="Sin fecha de entrega" className="flex flex-col gap-2 print:hidden">
              <h3 className="border-b border-border pb-1 font-semibold">Sin fecha de entrega</h3>
              <p className="text-sm text-muted-foreground">De zonas sin días de reparto: se entregan en cuanto están listos.</p>
              <StopList stops={undated} />
            </section>
          )}
        </div>
      </SectionLayout>
    </AuthenticatedShell>
  );
}

function StopList({ stops, showDate, today }: { stops: RouteStop[]; showDate?: boolean; today?: string }) {
  return (
    <ol className="flex flex-col gap-2">
      {stops.map((stop, i) => (
        <li key={stop.id} className="flex gap-3 rounded-md border border-border p-3 text-sm print:break-inside-avoid" data-testid="ruta-parada">
          <span className="w-6 flex-shrink-0 font-semibold tabular-nums text-muted-foreground">{i + 1}.</span>
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap justify-between gap-2">
              <span className="font-semibold">
                {stop.folio} · {stop.name}
              </span>
              <span className="font-semibold tabular-nums">{stop.due > 0 ? `Cobrar ${formatCurrency(stop.due)}` : "Ya pagó en línea"}</span>
            </p>
            <p className="break-words">{stop.address}</p>
            <p className="text-muted-foreground">
              Tel. {stop.phone} · {stop.status === "LISTO" ? "Listo" : "Por preparar"}
              {stop.items.length > 0 &&
                ` · ${stop.items.reduce((n, item) => n + item.quantity, 0)} ${
                  stop.items.reduce((n, item) => n + item.quantity, 0) === 1 ? "pieza" : "piezas"
                }`}
            </p>
            {showDate && stop.deliveryDate && <p className="text-destructive">Era para el {formatDeliveryDate(stop.deliveryDate, today)}</p>}
            {stop.deliveryFailedAt && (
              <p className="text-destructive">No se pudo entregar{stop.deliveryFailReason ? `: ${stop.deliveryFailReason}` : ""}</p>
            )}
            {stop.notes && <p className="text-muted-foreground">Nota: {stop.notes}</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}
