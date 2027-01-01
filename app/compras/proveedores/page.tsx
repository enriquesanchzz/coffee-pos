import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { hasPermission } from "@/lib/permissions";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { requireAdminPage } from "@/lib/admin-page";
import { getSuppliers } from "@/lib/purchases";
import { pluralize } from "@/lib/utils";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { ComprasLayout } from "@/components/compras/compras-layout";
import { NewLink, SectionList, SectionRow } from "@/components/compras/section-list";

export const metadata: Metadata = { title: "Proveedores" };

export default async function ProveedoresPage() {
  const employee = await requireAdminPage("/compras/proveedores");

  const canManage =
    (await hasPermission(employee.id, DEFAULT_BRANCH_ID, "ORDEN_COMPRA_CREAR")) ||
    (await hasPermission(employee.id, DEFAULT_BRANCH_ID, "COMPRA_REGISTRAR"));
  if (!canManage) redirect("/pos");

  const suppliers = await getSuppliers();

  return (
    <AuthenticatedShell isAdmin employeeName={employee.name} contentClassName="overflow-hidden">
      <ComprasLayout action={<NewLink href="/compras/proveedores/nuevo" label="+ Nuevo proveedor" short="+ Nuevo" />}>
        <SectionList label="Proveedores" empty="Todavía no hay proveedores.">
          {suppliers.map((supplier) => (
            <SectionRow
              key={supplier.id}
              href={`/compras/proveedores/${supplier.id}`}
              title={supplier.name}
              detail={[pluralize(supplier.ingredientCount, "insumo"), supplier.phone].filter(Boolean).join(" · ")}
              status={supplier.isActive ? undefined : { label: "Inactivo", tone: "plain" }}
            />
          ))}
        </SectionList>
      </ComprasLayout>
    </AuthenticatedShell>
  );
}
