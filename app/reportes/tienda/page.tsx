import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAdminPage } from "@/lib/admin-page";
import { hasPermission } from "@/lib/permissions";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { visibleReportSections } from "@/lib/navigation";
import { getStoreAnalytics } from "@/lib/store-analytics";
import { ANALYTICS_PERIODS } from "@/lib/store-analytics-shared";
import { formatDateTime } from "@/lib/time";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { SectionLayout, SectionLinksNav } from "@/components/layout/section-nav";
import { StatCard } from "@/components/ui/stat-card";
import { BarList, ColumnChart } from "@/components/reportes/charts";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Tienda en línea · Reportes" };

const HREF = "/reportes/tienda";

function pct(v: number | null) {
  return v === null ? "—" : `${v.toLocaleString("es-MX", { maximumFractionDigits: 1 })}%`;
}
function ratio(v: number | null) {
  return v === null ? "—" : pct(Math.round(v * 1000) / 10);
}
function dayLabel(key: string) {
  const [y, m, d] = key.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return {
    label: date.toLocaleDateString("es-MX", { day: "2-digit", month: "short", timeZone: "UTC" }),
    title: date.toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }),
  };
}

// Analítica propia de la tienda (lib/store-analytics.ts): visitas, fuentes,
// embudo por producto y búsquedas sin resultado. Mismo permiso que
// Estadísticas.
export default async function TiendaReportPage({ searchParams }: { searchParams: Promise<{ dias?: string }> }) {
  const employee = await requireAdminPage(HREF);
  const [canUtilidad, canInventario, canEstadisticas] = await Promise.all([
    hasPermission(employee.id, DEFAULT_BRANCH_ID, "REPORTE_UTILIDAD_VER"),
    hasPermission(employee.id, DEFAULT_BRANCH_ID, "REPORTE_INVENTARIO_VER"),
    hasPermission(employee.id, DEFAULT_BRANCH_ID, "ESTADISTICAS_GESTIONAR"),
  ]);
  if (!canEstadisticas) redirect("/reportes");

  const { dias } = await searchParams;
  const days = (ANALYTICS_PERIODS as readonly number[]).includes(Number(dias)) ? Number(dias) : 30;
  const data = await getStoreAnalytics(days);

  return (
    <AuthenticatedShell isAdmin employeeName={employee.name} contentClassName="overflow-hidden">
      <SectionLayout
        title="Reportes"
        description="Utilidad, conciliación de pagos, costo de recetas, inventario, estadísticas y clientes."
        nav={
          <SectionLinksNav
            label="Reportes"
            sections={visibleReportSections({ utilidad: canUtilidad, inventario: canInventario, estadisticas: canEstadisticas })}
            active={HREF}
          />
        }
      >
        <div className="mx-auto flex max-w-4xl flex-col gap-6 p-4 sm:p-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">Tienda en línea</h2>
              <p className="text-sm text-muted-foreground">
                Quién visita la tienda, de dónde llega, qué productos ven y no compran, y qué buscan sin encontrar.
                Anónimo: no guarda IP ni datos del cliente.
              </p>
            </div>
            <nav aria-label="Periodo" className="flex gap-1">
              {ANALYTICS_PERIODS.map((d) => (
                <Link
                  key={d}
                  href={`${HREF}?dias=${d}`}
                  aria-current={d === days ? "page" : undefined}
                  className={cn(
                    "inline-flex min-h-11 items-center rounded-md border px-3 text-sm",
                    d === days ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-muted"
                  )}
                >
                  {d} días
                </Link>
              ))}
            </nav>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="analitica-resumen">
            <StatCard label="Visitas" value={data.visits.toLocaleString("es-MX")} />
            <StatCard label="Visitantes" value={data.visitors.toLocaleString("es-MX")} hint="Navegadores distintos" />
            <StatCard label="Pedidos" value={data.orders.toLocaleString("es-MX")} hint="Sin cancelados" />
            <StatCard label="Conversión" value={pct(data.conversion)} hint="Visitas que terminaron en pedido" />
          </div>

          <section className="flex flex-col gap-2">
            <h3 className="text-base font-semibold">Visitas por día</h3>
            <ColumnChart
              unit="count"
              label="Visitas por día"
              emptyText="Todavía no hay visitas en este periodo."
              points={data.dailyVisits.map((d) => ({ key: d.date, ...dayLabel(d.date), value: d.visits }))}
            />
          </section>

          <section className="flex flex-col gap-2" data-testid="analitica-fuentes">
            <h3 className="text-base font-semibold">De dónde llegan</h3>
            <p className="text-sm text-muted-foreground">
              Para saber qué link compartido funciona, agrégale <code>?utm_source=nombre</code> (p. ej.{" "}
              <code>/tienda?utm_source=volante</code>).
            </p>
            <BarList
              label="Visitas por fuente"
              emptyText="Todavía no hay visitas en este periodo."
              items={data.sources.map((s) => ({
                key: s.source,
                name: s.source,
                value: s.visits,
                figure: `${s.visits.toLocaleString("es-MX")} visitas`,
                detail: `${s.orders} pedido${s.orders === 1 ? "" : "s"} · ${pct(s.conversion)}`,
              }))}
            />
          </section>

          <section className="flex flex-col gap-2">
            <h3 className="text-base font-semibold">Embudo por producto</h3>
            <p className="text-sm text-muted-foreground">
              Visitas que vieron el producto, lo agregaron al carrito y pedidos que lo incluyen.
            </p>
            {data.funnel.length === 0 ? (
              <p className="text-sm text-muted-foreground">Todavía no hay vistas de productos en este periodo.</p>
            ) : (
              <div className="overflow-x-auto rounded-md border border-border">
                <table className="w-full text-sm" data-testid="analitica-embudo">
                  <thead className="bg-muted/40 text-left text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 font-medium">Producto</th>
                      <th className="px-3 py-2 text-right font-medium">Vistas</th>
                      <th className="px-3 py-2 text-right font-medium">Carrito</th>
                      <th className="px-3 py-2 text-right font-medium">Pedidos</th>
                      <th className="px-3 py-2 font-medium">Nota</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.funnel.map((r) => (
                      <tr key={r.productId} className="border-t border-border" data-testid={`embudo-${r.productId}`}>
                        <td className="px-3 py-2">
                          <Link href={`/tienda/producto/${r.productId}`} className="hover:underline">
                            {r.name}
                          </Link>
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">{r.views}</td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {r.carts} <span className="text-muted-foreground">({ratio(r.cartRate)})</span>
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {r.orders} <span className="text-muted-foreground">({ratio(r.orderRate)})</span>
                        </td>
                        <td className="px-3 py-2 text-muted-foreground">
                          {r.flag === "no-se-agrega"
                            ? "Lo ven y no lo agregan: revisa precio, fotos o descripción"
                            : r.flag === "no-convierte"
                              ? "Lo agregan y no lo piden: revisa envío o existencias"
                              : ""}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="flex flex-col gap-2">
            <h3 className="text-base font-semibold">Búsquedas sin resultado</h3>
            <p className="text-sm text-muted-foreground">
              Lo que la gente buscó y la tienda no encontró: productos que faltan o nombres que se escriben distinto.
            </p>
            {data.emptySearches.length === 0 ? (
              <p className="text-sm text-muted-foreground">Ninguna búsqueda sin resultado en este periodo.</p>
            ) : (
              <ul className="divide-y divide-border rounded-md border border-border text-sm" data-testid="analitica-sin-resultado">
                {data.emptySearches.map((s) => (
                  <li key={s.query} className="flex items-center justify-between gap-3 px-3 py-2">
                    <span className="font-medium">“{s.query}”</span>
                    <span className="text-right text-muted-foreground tabular-nums">
                      {s.empty} vez{s.empty === 1 ? "" : "es"} sin resultado · última {formatDateTime(s.last)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {data.topSearches.length > 0 && (
            <section className="flex flex-col gap-2">
              <h3 className="text-base font-semibold">Lo más buscado</h3>
              <BarList
                label="Búsquedas"
                items={data.topSearches.map((s) => ({
                  key: s.query,
                  name: s.query,
                  value: s.searches,
                  figure: `${s.searches}`,
                  detail: s.empty > 0 ? `${s.empty} sin resultado` : undefined,
                }))}
              />
            </section>
          )}
        </div>
      </SectionLayout>
    </AuthenticatedShell>
  );
}
