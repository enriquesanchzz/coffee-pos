import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { requireAdminPage } from "@/lib/admin-page";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { prisma } from "@/lib/prisma";
import { canManageOrders, OrdersScreen } from "@/components/compras/orders-screen";

export const metadata: Metadata = { title: "Orden de compra" };

export default async function DetalleOrdenPage({ params }: { params: Promise<{ purchaseOrderId: string }> }) {
  const employee = await requireAdminPage("/compras");
  if (!(await canManageOrders(employee.id))) redirect("/pos");
  const { purchaseOrderId } = await params;
  // Solo las de esta sucursal están en la lista.
  if (!(await prisma.purchaseOrder.count({ where: { id: purchaseOrderId, branchId: DEFAULT_BRANCH_ID } }))) notFound();
  return <OrdersScreen employee={employee} orderId={purchaseOrderId} showAll={false} />;
}
