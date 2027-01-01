import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { requireAdminPage } from "@/lib/admin-page";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { getCustomerRedirect } from "@/lib/customers";
import { hasPermission } from "@/lib/permissions";
import { CustomersScreen, type CustomersSearchParams } from "@/components/clientes/customers-screen";

export const metadata: Metadata = { title: "Detalle de cliente" };

// A esta dirección llevan Mascotas, Mensajes, Ventas y Papelera.
export default async function DetalleClientePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<CustomersSearchParams>;
}) {
  const employee = await requireAdminPage("/clientes");
  if (!(await hasPermission(employee.id, DEFAULT_BRANCH_ID, "CLIENTE_CONFIGURAR"))) redirect("/clientes");

  const { id } = await params;
  const found = await getCustomerRedirect(id);
  if (!found) notFound();
  // Se fusionó con otro (Clientes → Limpieza).
  if (found.mergedIntoId) redirect(`/clientes/${found.mergedIntoId}`);
  return <CustomersScreen employee={employee} canEdit params={await searchParams} customerId={id} />;
}
