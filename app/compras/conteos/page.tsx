import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { hasPermission } from "@/lib/permissions";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { requireAdminPage } from "@/lib/admin-page";
import { getPhysicalCounts } from "@/lib/counts";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { ComprasLayout } from "@/components/compras/compras-layout";
import { NewLink, SectionList, SectionRow } from "@/components/compras/section-list";
import { physicalCountStatusLabels } from "@/components/compras/enum-labels";
import { formatShortDateWithYear } from "@/lib/time";
import { pluralize } from "@/lib/utils";

export const metadata: Metadata = { title: "Conteos físicos" };

export default async function ConteosPage() {
  const employee = await requireAdminPage("/compras/conteos");

  const canManage =
    (await hasPermission(employee.id, DEFAULT_BRANCH_ID, "INVENTARIO_AJUSTAR")) ||
    (await hasPermission(employee.id, DEFAULT_BRANCH_ID, "INVENTARIO_CONSULTAR"));
  if (!canManage) redirect("/pos");

  const counts = await getPhysicalCounts();

  return (
    <AuthenticatedShell isAdmin employeeName={employee.name} contentClassName="overflow-hidden">
      <ComprasLayout action={<NewLink href="/compras/conteos/nuevo" label="+ Nuevo conteo" short="+ Nuevo" />}>
        <SectionList label="Conteos físicos" empty="Todavía no hay conteos.">
          {counts.map((count) => (
            <SectionRow
              key={count.id}
              href={`/compras/conteos/${count.id}`}
              title={count.performedByName}
              detail={`${formatShortDateWithYear(count.startedAt)} · ${pluralize(count.lineCount, "insumo")}`}
              status={{
                label: physicalCountStatusLabels[count.status as keyof typeof physicalCountStatusLabels] ?? count.status,
                tone: count.status === "APROBADO" ? "ok" : count.status === "RECHAZADO" ? "plain" : "honey",
              }}
            />
          ))}
        </SectionList>
      </ComprasLayout>
    </AuthenticatedShell>
  );
}
