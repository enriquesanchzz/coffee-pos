import type { Metadata } from "next";
import { requireAdminPage } from "@/lib/admin-page";
import { OrdersScreen } from "@/components/compras/orders-screen";

export const metadata: Metadata = { title: "Compras" };

export default async function ComprasPage({ searchParams }: { searchParams: Promise<{ orden?: string; ver?: string }> }) {
  const employee = await requireAdminPage("/compras");
  const { orden, ver } = await searchParams;
  return <OrdersScreen employee={employee} orderId={orden ?? null} showAll={ver === "todas"} />;
}
