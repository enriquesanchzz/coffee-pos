import type { Metadata } from "next";
import Link from "next/link";
import { requireAdminPage } from "@/lib/admin-page";
import { getAuditActors, getAuditLog, isAuditCategory } from "@/lib/audit-log";
import { AUDIT_CATEGORIES, auditActionLabel, auditCategory, type AuditChanges } from "@/lib/audit-shared";
import { isDateKey } from "@/lib/expense-shared";
import { formatDateTime } from "@/lib/time";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { ConfiguracionLayout } from "@/components/configuracion/configuracion-layout";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";

export const metadata: Metadata = { title: "Bitácora" };

type Params = { categoria?: string; empleado?: string; desde?: string; hasta?: string; q?: string; pagina?: string };

// Bitácora de Administración (lib/audit.ts). Solo lectura: no hay forma de
// editar ni borrar una entrada.
export default async function BitacoraPage({ searchParams }: { searchParams: Promise<Params> }) {
  const employee = await requireAdminPage("/administracion/bitacora");
  const params = await searchParams;
  const category = isAuditCategory(params.categoria) ? params.categoria : undefined;
  const from = isDateKey(params.desde) ? params.desde : undefined;
  const to = isDateKey(params.hasta) ? params.hasta : undefined;
  const q = params.q?.trim().slice(0, 80) || undefined;
  const page = Math.max(1, Math.floor(Number(params.pagina)) || 1);

  const [actors, log] = await Promise.all([
    getAuditActors(),
    getAuditLog({ category, actorId: params.empleado || undefined, from, to, q, page }),
  ]);

  const query = (p: number) => {
    const sp = new URLSearchParams();
    if (category) sp.set("categoria", category);
    if (params.empleado) sp.set("empleado", params.empleado);
    if (from) sp.set("desde", from);
    if (to) sp.set("hasta", to);
    if (q) sp.set("q", q);
    sp.set("pagina", String(p));
    return `/administracion/bitacora?${sp.toString()}`;
  };

  return (
    <AuthenticatedShell isAdmin employeeName={employee.name} contentClassName="overflow-hidden">
      <ConfiguracionLayout>
        <div>
          <h2 className="text-lg font-semibold">Bitácora</h2>
          <p className="text-sm text-muted-foreground">
            Quién cambió qué y cuándo: precios, configuración, empleados, anulaciones, devoluciones, caja, inventario,
            compras, gastos y entradas a Administración. Las entradas no se pueden editar ni borrar.
          </p>
        </div>

        <form method="get" className="grid gap-3 rounded-lg border border-border p-3 sm:grid-cols-2 lg:grid-cols-3">
          <div className="flex flex-col gap-1">
            <Label htmlFor="bitacora-categoria">Tipo</Label>
            <Select id="bitacora-categoria" name="categoria" defaultValue={category ?? ""}>
              <option value="">Todo</option>
              {Object.entries(AUDIT_CATEGORIES).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="bitacora-empleado">Quién</Label>
            <Select id="bitacora-empleado" name="empleado" defaultValue={params.empleado ?? ""}>
              <option value="">Todos</option>
              {actors.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="bitacora-q">Buscar</Label>
            <Input id="bitacora-q" name="q" placeholder="ej. folio, producto, motivo" defaultValue={q ?? ""} />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="bitacora-desde">Desde</Label>
            <Input id="bitacora-desde" name="desde" type="date" defaultValue={from ?? ""} />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="bitacora-hasta">Hasta</Label>
            <Input id="bitacora-hasta" name="hasta" type="date" defaultValue={to ?? ""} />
          </div>
          <div className="flex items-end gap-2">
            <button type="submit" className={buttonVariants({ className: "flex-1" })}>
              Filtrar
            </button>
            <Link href="/administracion/bitacora" className={buttonVariants({ variant: "outline" })}>
              Limpiar
            </Link>
          </div>
        </form>

        <p className="text-sm text-muted-foreground" data-testid="bitacora-total">
          {log.total === 0 ? "Sin movimientos con estos filtros." : `${log.total.toLocaleString("es-MX")} movimientos`}
        </p>

        {log.rows.length > 0 && (
          <Card>
            <CardContent className="p-0">
              <ul className="divide-y divide-border" data-testid="bitacora">
                {log.rows.map((row) => {
                  const cat = auditCategory(row.action);
                  const details = (row.details ?? null) as Record<string, unknown> | null;
                  const changes = (details?.cambios ?? null) as AuditChanges | null;
                  const extra = details ? Object.entries(details).filter(([k]) => k !== "cambios") : [];
                  return (
                    <li key={row.id} className="flex flex-col gap-1 p-3 text-sm">
                      <div className="flex flex-wrap items-center gap-2">
                        {cat && <Badge variant="outline">{AUDIT_CATEGORIES[cat]}</Badge>}
                        <span className="font-medium">{auditActionLabel(row.action)}</span>
                        <span className="ml-auto text-xs text-muted-foreground">{formatDateTime(row.createdAt)}</span>
                      </div>
                      <p>{row.summary}</p>
                      <p className="text-xs text-muted-foreground">
                        {row.actorName ?? "Sin identificar"}
                        {row.ip && ` · IP ${row.ip}`}
                        {row.entityType === "Sale" && row.entityId && (
                          <>
                            {" · "}
                            <Link href={`/ventas/${row.entityId}`} className="text-primary underline underline-offset-2">
                              ver venta
                            </Link>
                          </>
                        )}
                      </p>
                      {(changes || extra.length > 0) && (
                        <details className="text-xs">
                          <summary className="cursor-pointer text-muted-foreground">Detalle</summary>
                          {changes && (
                            <table className="mt-1 w-full text-left">
                              <thead>
                                <tr className="text-muted-foreground">
                                  <th className="pr-2 font-normal">Campo</th>
                                  <th className="pr-2 font-normal">Antes</th>
                                  <th className="font-normal">Después</th>
                                </tr>
                              </thead>
                              <tbody>
                                {Object.entries(changes).map(([field, change]) => (
                                  <tr key={field} className="align-top">
                                    <td className="pr-2">{field}</td>
                                    <td className="break-all pr-2">{String(change.antes ?? "—")}</td>
                                    <td className="break-all">{String(change.despues ?? "—")}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          )}
                          {extra.length > 0 && (
                            <dl className="mt-1 grid grid-cols-[auto,1fr] gap-x-2">
                              {extra.map(([k, v]) => (
                                <div key={k} className="contents">
                                  <dt className="text-muted-foreground">{k}</dt>
                                  <dd className="break-all">{typeof v === "object" ? JSON.stringify(v) : String(v)}</dd>
                                </div>
                              ))}
                            </dl>
                          )}
                        </details>
                      )}
                    </li>
                  );
                })}
              </ul>
            </CardContent>
          </Card>
        )}

        {log.pages > 1 && (
          <nav aria-label="Páginas" className="flex items-center justify-between gap-2 text-sm">
            {page > 1 ? (
              <Link href={query(page - 1)} className={buttonVariants({ variant: "outline", size: "sm" })}>
                ← Más recientes
              </Link>
            ) : (
              <span />
            )}
            <span className="text-muted-foreground">
              Página {page} de {log.pages}
            </span>
            {page < log.pages ? (
              <Link href={query(page + 1)} className={buttonVariants({ variant: "outline", size: "sm" })}>
                Más antiguos →
              </Link>
            ) : (
              <span />
            )}
          </nav>
        )}
      </ConfiguracionLayout>
    </AuthenticatedShell>
  );
}
