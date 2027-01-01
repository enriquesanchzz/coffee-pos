import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireAdminPage } from "@/lib/admin-page";
import { saleExists, type SalesSearchParams } from "@/lib/sales";
import { SalesScreen } from "@/components/ventas/sales-screen";

export const metadata: Metadata = { title: "Detalle de venta" };

// A esta dirección llevan Bitácora, Pedidos, Clientes y Conciliación.
export default async function VentaDetallePage({
  params,
  searchParams,
}: {
  params: Promise<{ saleId: string }>;
  searchParams: Promise<SalesSearchParams>;
}) {
  const employee = await requireAdminPage("/ventas");
  const { saleId } = await params;
  if (!(await saleExists(saleId))) notFound();
  return <SalesScreen employee={employee} params={await searchParams} saleId={saleId} />;
}
