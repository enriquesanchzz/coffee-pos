import type { Metadata } from "next";
import Link from "next/link";
import { requireAdminPage } from "@/lib/admin-page";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { getStatsReport } from "@/lib/reports";
import { getOpenShift } from "@/lib/catalog";
import { getInventoryOverview } from "@/lib/inventory";
import { getBusinessSettings } from "@/lib/settings";
import { getDueReminders } from "@/lib/reminders";
import { upcomingSeasons } from "@/lib/seasons";
import { SEASONS_HREF, statusPhrase } from "@/lib/seasons-shared";
import { countOpenFeedback } from "@/lib/feedback";
import { FEEDBACK_HREF } from "@/lib/feedback-shared";
import { getChecklistSummary } from "@/lib/checklists";
import { CHECKLISTS_HREF } from "@/lib/checklists-shared";
import { countRecentErrors } from "@/lib/error-log";
import { ERRORS_HREF } from "@/lib/error-log-shared";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { LowStockCard } from "@/components/inventario/low-stock-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCurrency } from "@/lib/utils";
import { hoursSince, shiftOpenedSince, zonedDateKey, zonedEndOfDay, zonedStartOfDay } from "@/lib/time";
import { buttonVariants } from "@/components/ui/button";
import { StatCard } from "@/components/ui/stat-card";
import { ConfiguracionLayout } from "@/components/configuracion/configuracion-layout";

export const metadata: Metadata = { title: "Administración" };

// Accesos rápidos — Empleados y Configuración ya viven en sus propias
// rutas (ver Sidebar); Descuentos/Promociones se agregan aquí cuando
// existan sus rutas (Frentes C/D de la reestructuración).
const adminSections = [
  { href: "/clientes", label: "Clientes", description: "Alta, edición y top de compras." },
  { href: "/descuentos", label: "Códigos de descuento", description: "Para clientes, campañas y empleados." },
  { href: "/promociones", label: "Promociones", description: "Paquetes, 2x1 y días temáticos." },
  { href: "/reportes", label: "Reportes", description: "Utilidad, recetas, inventario y estadísticas." },
  { href: "/compras", label: "Compras", description: "Órdenes de compra y proveedores." },
  { href: "/productos", label: "Productos", description: "Catálogo, recetas y variantes." },
  { href: "/inventario", label: "Inventario", description: "Insumos, categorías y stock." },
  { href: "/empleados", label: "Empleados", description: "Roles y acceso." },
];

export default async function AdministracionPage() {
  const actor = await requireAdminPage("/administracion");

  // "Hoy" en la zona horaria de la sucursal, no la del servidor.
  const todayKey = zonedDateKey(new Date());
  const startOfDay = zonedStartOfDay(todayKey);
  const endOfDay = zonedEndOfDay(todayKey);

  const [todayStats, shift, inventory, settings] = await Promise.all([
    getStatsReport(startOfDay, endOfDay),
    getOpenShift(DEFAULT_BRANCH_ID),
    getInventoryOverview(),
    getBusinessSettings(),
  ]);
  const [reminders, seasons, feedback, checklists, recentErrors] = await Promise.all([
    getDueReminders(settings),
    upcomingSeasons(todayKey),
    countOpenFeedback(),
    getChecklistSummary(todayKey),
    countRecentErrors(),
  ]);
  // S4: un turno olvidado de ayer no debe verse como de hoy.
  const shiftHours = shift ? hoursSince(shift.openedAt) : 0;
  const shiftOverdue = shift !== null && shiftHours >= settings.shiftWarnHours;

  const lowStockItems = inventory.filter((item) => item.isLow);

  return (
    <AuthenticatedShell isAdmin employeeName={actor.name} contentClassName="overflow-hidden">
      <ConfiguracionLayout>
        <div>
          <h2 className="text-lg font-semibold">Resumen</h2>
          <p className="text-sm text-muted-foreground">Ventas, caja y stock de hoy, y accesos rápidos.</p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <StatCard
            label="Ventas de hoy"
            value={formatCurrency(todayStats.totalRevenue)}
            hint={
              <>
                {todayStats.totalSales} venta{todayStats.totalSales === 1 ? "" : "s"} · ticket prom.{" "}
                {formatCurrency(todayStats.averageTicket)}
              </>
            }
          />
          <StatCard
            label="Turno de caja"
            value={
              shift ? (
                <span className="flex items-center gap-2">
                  Abierto
                  <span className="rounded-full border border-current px-2 py-0.5 text-[10px] font-semibold opacity-90">
                    {shift.type}
                  </span>
                </span>
              ) : (
                "Cerrado"
              )
            }
            hint={
              shift ? (
                <span data-testid="turno-desde">
                  {shiftOpenedSince(shift.openedAt)} · {shift.cashier.name}
                  {shiftOverdue && (
                    // Sobre el color de acento: chip claro para que el rojo se lea.
                    <span
                      className="mt-1.5 inline-block rounded bg-background px-1.5 py-0.5 font-semibold text-destructive"
                      data-testid="turno-largo"
                    >
                      Lleva {shiftHours >= 48 ? `${Math.floor(shiftHours / 24)} días` : `${shiftHours} horas`} abierto: haz el corte en Caja.
                    </span>
                  )}
                </span>
              ) : (
                "No hay turno abierto."
              )
            }
          />
          <StatCard
            label="Stock bajo"
            value={lowStockItems.length}
            hint={
              lowStockItems.length === 0
                ? "Todo el inventario está en orden."
                : "insumo" + (lowStockItems.length === 1 ? "" : "s") + " sin stock o por debajo del mínimo"
            }
          />
        </div>

        <LowStockCard items={lowStockItems} />

        {/* Checklists de hoy / esta semana (lib/checklists.ts). */}
        {checklists.length > 0 && (
          <Card data-testid="checklists-resumen">
            <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-6 text-sm">
              <ul className="flex flex-wrap gap-x-4 gap-y-1">
                {checklists.map((c) => (
                  <li key={c.id}>
                    <span className="font-medium">{c.name}</span>{" "}
                    <span className={c.complete ? "text-emerald-700" : "text-muted-foreground"}>
                      {c.complete ? "✓ completa" : `${c.done} de ${c.total}`}
                    </span>
                  </li>
                ))}
              </ul>
              <Link href={CHECKLISTS_HREF} className={buttonVariants({ variant: "outline", size: "sm", className: "h-9" })}>
                Ver checklists
              </Link>
            </CardContent>
          </Card>
        )}

        {/* Errores del sistema pendientes de las últimas 24 h (lib/error-log.ts). */}
        {recentErrors.kinds > 0 && (
          <Card data-testid="errores-resumen">
            <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-6 text-sm">
              <span>
                Sistema: {recentErrors.kinds} error{recentErrors.kinds === 1 ? "" : "es"} sin revisar en las últimas 24 horas.
              </span>
              <Link href={ERRORS_HREF} className={buttonVariants({ variant: "outline", size: "sm", className: "h-9" })}>
                Ver errores
              </Link>
            </CardContent>
          </Card>
        )}

        {/* Buzón: mensajes nuevos o quejas sin resolver (lib/feedback.ts). */}
        {(feedback.fresh > 0 || feedback.complaints > 0) && (
          <Card data-testid="buzon-resumen">
            <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-6 text-sm">
              <span>
                Buzón: {feedback.fresh} mensaje{feedback.fresh === 1 ? "" : "s"} nuevo{feedback.fresh === 1 ? "" : "s"}
                {feedback.complaints > 0 &&
                  ` · ${feedback.complaints} queja${feedback.complaints === 1 ? "" : "s"} sin resolver`}
                .
              </span>
              <Link href={FEEDBACK_HREF} className={buttonVariants({ variant: "outline", size: "sm", className: "h-9" })}>
                Ver buzón
              </Link>
            </CardContent>
          </Card>
        )}

        {/* Temporadas en curso o por empezar (lib/seasons-shared.ts). */}
        {seasons.length > 0 && (
          <Card data-testid="temporadas-resumen">
            <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-6 text-sm">
              <ul className="flex flex-col gap-0.5">
                {seasons.map((s) => (
                  <li key={s.id}>
                    <span className="font-medium">{s.name}</span>
                    <span className="text-muted-foreground"> · {statusPhrase(s)}</span>
                  </li>
                ))}
              </ul>
              <Link href={SEASONS_HREF} className={buttonVariants({ variant: "outline", size: "sm", className: "h-9" })}>
                Preparar temporada
              </Link>
            </CardContent>
          </Card>
        )}

        {reminders.length > 0 && (
          <Card>
            <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-6 text-sm">
              <span>
                {reminders.length} recordatorio{reminders.length === 1 ? "" : "s"} por WhatsApp pendiente
                {reminders.length === 1 ? "" : "s"} (te extrañamos / resurtido).
              </span>
              <Link
                href="/clientes/recordatorios"
                className={buttonVariants({ variant: "outline", size: "sm", className: "h-9" })}
              >
                Ver recordatorios
              </Link>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle>Accesos rápidos</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {adminSections.map((section) => (
                <Link
                  key={section.href}
                  href={section.href}
                  className="rounded-lg border p-4 text-sm hover:bg-accent"
                >
                  <p className="font-medium">{section.label}</p>
                  <p className="text-xs text-muted-foreground">{section.description}</p>
                </Link>
              ))}
            </div>
          </CardContent>
        </Card>
      </ConfiguracionLayout>
    </AuthenticatedShell>
  );
}
