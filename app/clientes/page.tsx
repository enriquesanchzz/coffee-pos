import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireAdminPage } from "@/lib/admin-page";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { getCustomerRedirect } from "@/lib/customers";
import { hasPermission } from "@/lib/permissions";
import { CustomersScreen, type CustomersSearchParams } from "@/components/clientes/customers-screen";

export const metadata: Metadata = { title: "Clientes" };

export default async function ClientesPage({ searchParams }: { searchParams: Promise<CustomersSearchParams & { cliente?: string }> }) {
  const employee = await requireAdminPage("/clientes");
  const { cliente, ...params } = await searchParams;
  const canEdit = await hasPermission(employee.id, DEFAULT_BRANCH_ID, "CLIENTE_CONFIGURAR");
  const found = cliente && canEdit ? await getCustomerRedirect(cliente) : null;
  if (found?.mergedIntoId) redirect(`/clientes/${found.mergedIntoId}`);
  return <CustomersScreen employee={employee} canEdit={canEdit} params={params} customerId={found ? cliente! : null} />;
}
