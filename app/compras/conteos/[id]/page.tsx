import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { hasPermission } from "@/lib/permissions";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { requireAdminPage } from "@/lib/admin-page";
import { getPhysicalCountDetail } from "@/lib/counts";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { ComprasLayout } from "@/components/compras/compras-layout";
import { sectionContentClass } from "@/components/layout/module-classes";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ApproveCountForm } from "@/components/compras/approve-count-form";
import { physicalCountStatusLabels, unitLabels } from "@/components/compras/enum-labels";
import { formatDate, formatDateTime } from "@/lib/time";
import { orNotFound } from "@/lib/not-found";

export const metadata: Metadata = { title: "Conteo físico" };

export default async function DetalleConteoPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const employee = await requireAdminPage("/compras/conteos");

  const canManage =
    (await hasPermission(employee.id, DEFAULT_BRANCH_ID, "INVENTARIO_AJUSTAR")) ||
    (await hasPermission(employee.id, DEFAULT_BRANCH_ID, "INVENTARIO_CONSULTAR"));
  if (!canManage) redirect("/pos");

  const { id } = await params;
  const count = await orNotFound(getPhysicalCountDetail(id));
  const statusLabel =
    physicalCountStatusLabels[count.status as keyof typeof physicalCountStatusLabels] ?? count.status;

  return (
    <AuthenticatedShell
      isAdmin
      employeeName={employee.name}
      contentClassName="overflow-hidden"
      crumb={`Conteo del ${formatDate(count.startedAt)}`}
    >
      <ComprasLayout>
        <div className={sectionContentClass}>
          <div>
            <h2 className="text-xl font-semibold">Conteo — {count.performedByName}</h2>
            <p className="text-sm text-muted-foreground">
              {statusLabel} · {formatDateTime(count.startedAt)}
              {count.approvedByName && ` · resuelto por ${count.approvedByName}`}
            </p>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Líneas</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              {count.lines.map((line) => {
                const unitLabel = unitLabels[line.unit as keyof typeof unitLabels] ?? line.unit;
                const diff = line.physicalQty - line.theoreticalQty;
                return (
                  <div
                    key={line.id}
                    className="flex items-center justify-between border-b border-border pb-2 text-sm last:border-0"
                  >
                    <p>{line.ingredientName}</p>
                    <p className="text-xs text-muted-foreground">
                      teórico {line.theoreticalQty} {unitLabel} · físico {line.physicalQty} {unitLabel}
                      {diff !== 0 && ` · diferencia ${diff > 0 ? "+" : ""}${diff}`}
                    </p>
                  </div>
                );
              })}
            </CardContent>
          </Card>

          {count.status === "PENDIENTE_APROBACION" && <ApproveCountForm physicalCountId={count.id} />}
        </div>
      </ComprasLayout>
    </AuthenticatedShell>
  );
}
