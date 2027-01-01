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
import { SEASONS_HREF, seasonSentence } from "@/lib/seasons-shared";
import { countOpenFeedback } from "@/lib/feedback";
import { FEEDBACK_HREF } from "@/lib/feedback-shared";
import { getChecklistSummary } from "@/lib/checklists";
import { CHECKLISTS_HREF } from "@/lib/checklists-shared";
import { countRecentErrors } from "@/lib/error-log";
import { ERRORS_HREF } from "@/lib/error-log-shared";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { ModuleHeader } from "@/components/layout/module-screen";
import { ModulesGrid } from "@/components/administracion/modules-grid";
import { ColumnChart } from "@/components/reportes/charts";
import { dailyPoints } from "@/components/reportes/estadisticas-report";
import { cn, formatCurrency, pluralize } from "@/lib/utils";
import { addDaysToKey, formatDayMonth, formatWeekdayDate, hoursSince, zonedDateKey, zonedEndOfDay, zonedStartOfDay } from "@/lib/time";

export const metadata: Metadata = { title: "Resumen" };

const DAYS = 30;

type Todo = { id: string; title: string; detail: string; href: string; action: string; label: string };

// Resumen de administración: lo vendido y una sola lista con lo que hay que
// atender. Lo que no tiene pendientes no aparece.
export default async function AdministracionPage() {
  const actor = await requireAdminPage("/administracion");

  // "Hoy" en la zona horaria de la sucursal, no la del servidor.
  const now = new Date();
  const todayKey = zonedDateKey(now);
  const fromKey = addDaysToKey(todayKey, 1 - DAYS);
  const endOfDay = zonedEndOfDay(todayKey);

  const [today, month, shift, inventory, settings] = await Promise.all([
    getStatsReport(zonedStartOfDay(todayKey), endOfDay),
    getStatsReport(zonedStartOfDay(fromKey), endOfDay),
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

  const todos: Todo[] = [];

  const shiftHours = shift ? hoursSince(shift.openedAt) : 0;
  if (shift && shiftHours >= settings.shiftWarnHours) {
    todos.push({
      id: "turno-largo",
      title: `La caja lleva ${shiftHours >= 48 ? `${Math.floor(shiftHours / 24)} días` : pluralize(shiftHours, "hora")} abierta`,
      detail: `Desde el ${formatDayMonth(shift.openedAt)} · ${shift.cashier.name}`,
      href: "/caja",
      action: "Hacer corte",
      label: "Hacer corte de caja",
    });
  }

  if (recentErrors.kinds > 0) {
    todos.push({
      id: "errores-resumen",
      title: `${pluralize(recentErrors.kinds, "error", "errores")} del sistema`,
      detail: "Sin revisar en las últimas 24 horas",
      href: ERRORS_HREF,
      action: "Ver",
      label: "Ver errores",
    });
  }

  if (feedback.fresh > 0 || feedback.complaints > 0) {
    const complaints = feedback.complaints > 0 ? `${pluralize(feedback.complaints, "queja")} sin resolver` : null;
    const fresh = feedback.fresh > 0 ? `${pluralize(feedback.fresh, "mensaje nuevo", "mensajes nuevos")} en el buzón` : null;
    todos.push({
      id: "buzon-resumen",
      title: complaints ?? fresh!,
      detail: complaints && fresh ? fresh : "Buzón de quejas y sugerencias",
      href: FEEDBACK_HREF,
      action: "Ver",
      label: "Ver buzón",
    });
  }

  const low = inventory.filter((item) => item.isLow);
  if (low.length > 0) {
    const negative = low.filter((item) => item.quantity < 0).length;
    const out = low.filter((item) => item.quantity === 0).length;
    const few = low.length - negative - out;
    todos.push({
      id: "stock-resumen",
      title: `${pluralize(low.length, "artículo")} por resurtir`,
      detail: [out && `${out} sin existencias`, negative && `${negative} en negativo`, few && `${few} con pocas`].filter(Boolean).join(" · "),
      href: "/compras",
      action: "Pedir",
      label: "Pedir lo que falta",
    });
  }

  if (reminders.length > 0) {
    todos.push({
      id: "recordatorios-resumen",
      title: `${pluralize(reminders.length, "mensaje")} por enviar`,
      detail: "Clientes que no han vuelto o a los que ya les toca resurtir",
      href: "/clientes/recordatorios",
      action: "Ver",
      label: "Ver recordatorios",
    });
  }

  if (seasons.length > 0) {
    // Primero las que faltan por empezar: son las que se pueden preparar.
    const sorted = [...seasons].sort((a, b) => Number(a.status === "EN_CURSO") - Number(b.status === "EN_CURSO"));
    todos.push({
      id: "temporadas-resumen",
      title: seasonSentence(sorted[0]),
      detail: sorted.slice(1).map(seasonSentence).join(" · ") || "Revisa qué surtir y qué promociones preparar",
      href: SEASONS_HREF,
      action: "Preparar",
      label: "Preparar temporada",
    });
  }

  const pendingLists = checklists.filter((c) => !c.complete);
  if (pendingLists.length > 0) {
    todos.push({
      id: "checklists-resumen",
      title: "Checklists de hoy",
      detail: pendingLists.map((c) => `${c.name} ${c.done} de ${c.total}`).join(" · "),
      href: CHECKLISTS_HREF,
      action: "Abrir",
      label: "Abrir checklists",
    });
  }

  const { points } = dailyPoints(month, fromKey, todayKey);
  const best = points.reduce((max, p) => (p.value > max.value ? p : max), points[0]);

  return (
    <AuthenticatedShell isAdmin employeeName={actor.name}>
      <ModuleHeader title="Resumen" description={formatWeekdayDate(now)} />
      <div className="flex flex-col gap-5 px-4 pb-6 md:px-6">
        <div className="grid grid-cols-2 gap-2 md:grid-cols-[3fr_2fr] md:gap-3">
          <Total
            main
            testId="vendido-hoy"
            label="Vendido hoy"
            value={formatCurrency(today.totalRevenue)}
            note={today.totalSales === 0 ? "Sin ventas todavía" : `${pluralize(today.totalSales, "venta")} · promedio ${formatCurrency(today.averageTicket)}`}
          />
          <Total testId="vendido-30" label={`Últimos ${DAYS} días`} value={formatCurrency(month.totalRevenue)} note={pluralize(month.totalSales, "venta")} />
        </div>

        <section aria-labelledby="por-atender" className="flex flex-col gap-2">
          <h2 id="por-atender" className="px-1 text-base font-semibold">
            Por atender
          </h2>
          {todos.length === 0 ? (
            <p className="rounded-2xl bg-card px-4 py-5 text-base font-medium">Todo al día</p>
          ) : (
            <ul className="divide-y divide-border rounded-2xl bg-card px-4">
              {todos.map((todo) => (
                <li key={todo.id} data-testid={todo.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="break-words text-base font-semibold leading-6">{todo.title}</p>
                    <p className="break-words text-sm text-muted-foreground">{todo.detail}</p>
                  </div>
                  <Link
                    href={todo.href}
                    aria-label={todo.label}
                    className="flex min-h-11 flex-shrink-0 items-center rounded-2xl border border-primary px-4 text-base font-semibold hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 dark:border-foreground"
                  >
                    {todo.action}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <ModulesGrid />

        <section aria-labelledby="ventas-por-dia" className="rounded-2xl bg-card p-4">
          <div className="mb-5 flex flex-wrap items-baseline justify-between gap-x-3">
            <h2 id="ventas-por-dia" className="text-base font-semibold">
              Ventas por día
            </h2>
            {best.value > 0 && (
              <p className="text-sm text-muted-foreground">
                Mejor día: {best.label}, {formatCurrency(best.value)}
              </p>
            )}
          </div>
          <ColumnChart points={month.totalSales === 0 ? [] : points} label="Ventas por día" emptyText={`Sin ventas en los últimos ${DAYS} días.`} />
        </section>
      </div>
    </AuthenticatedShell>
  );
}

function Total({ main = false, label, value, note, testId }: { main?: boolean; label: string; value: string; note: string; testId: string }) {
  return (
    <div data-testid={testId} className={cn("flex min-w-0 flex-col rounded-2xl px-4 py-3", main ? "bg-nav-active text-nav-active-foreground" : "bg-card")}>
      <p className="text-base font-medium">{label}</p>
      <p className={cn("break-words text-2xl font-bold tabular-nums tracking-tight", main ? "md:text-4xl" : "md:text-3xl")}>{value}</p>
      <p className={cn("text-sm", !main && "text-muted-foreground")}>{note}</p>
    </div>
  );
}
