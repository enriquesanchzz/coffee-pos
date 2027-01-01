import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { hasPermission } from "@/lib/permissions";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { requireAdminPage } from "@/lib/admin-page";
import { getTransferManifests } from "@/lib/transfers";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { ComprasLayout } from "@/components/compras/compras-layout";
import { NewLink, SectionList, SectionRow } from "@/components/compras/section-list";
import { transferStatusLabels } from "@/components/compras/enum-labels";
import { formatShortDateWithYear } from "@/lib/time";
import { pluralize } from "@/lib/utils";

export const metadata: Metadata = { title: "Transferencias" };

export default async function TransferenciasPage() {
  const employee = await requireAdminPage("/compras/transferencias");

  const canManage =
    (await hasPermission(employee.id, DEFAULT_BRANCH_ID, "INVENTARIO_AJUSTAR")) ||
    (await hasPermission(employee.id, DEFAULT_BRANCH_ID, "INVENTARIO_CONSULTAR"));
  if (!canManage) redirect("/pos");

  const manifests = await getTransferManifests();

  return (
    <AuthenticatedShell isAdmin employeeName={employee.name} contentClassName="overflow-hidden">
      <ComprasLayout action={<NewLink href="/compras/transferencias/nueva" label="+ Nueva transferencia" short="+ Nueva" />}>
        <SectionList label="Transferencias" empty="Todavía no hay transferencias.">
          {manifests.map((manifest) => (
            <SectionRow
              key={manifest.id}
              href={`/compras/transferencias/${manifest.id}`}
              title={`${manifest.fromName} → ${manifest.toName}`}
              detail={`${formatShortDateWithYear(manifest.sentAt)} · ${pluralize(manifest.itemCount, "producto")}`}
              status={{
                label: transferStatusLabels[manifest.status as keyof typeof transferStatusLabels] ?? manifest.status,
                tone: manifest.status === "RECIBIDO" ? "ok" : manifest.status === "CANCELADO" ? "plain" : "honey",
              }}
            />
          ))}
        </SectionList>
      </ComprasLayout>
    </AuthenticatedShell>
  );
}
