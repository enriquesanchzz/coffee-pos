import type { Metadata } from "next";
import { requireAdminPage } from "@/lib/admin-page";
import { saleExists, type SalesSearchParams } from "@/lib/sales";
import { SalesScreen } from "@/components/ventas/sales-screen";

export const metadata: Metadata = { title: "Ventas" };

export default async function VentasPage({ searchParams }: { searchParams: Promise<SalesSearchParams & { venta?: string }> }) {
  const employee = await requireAdminPage("/ventas");
  const { venta, ...params } = await searchParams;
  return <SalesScreen employee={employee} params={params} saleId={venta && (await saleExists(venta)) ? venta : null} />;
}
