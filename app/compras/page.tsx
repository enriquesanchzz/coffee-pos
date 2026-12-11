import type { Metadata } from "next";
import Link from "next/link";
import { requireAdminPage } from "@/lib/admin-page";
import { getPurchaseOrders } from "@/lib/purchases";
import { getInventoryOverview } from "@/lib/inventory";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { LowStockCard } from "@/components/inventario/low-stock-card";
import { ComprasLayout } from "@/components/compras/compras-layout";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCurrency } from "@/lib/utils";
import { purchaseOrderStatusLabels } from "@/components/compras/enum-labels";
import { formatDate } from "@/lib/time";

export const metadata: Metadata = { title: "Compras" };

export default async function ComprasPage() {
  const employee = await requireAdminPage("/compras");

  const [orders, inventory] = await Promise.all([getPurchaseOrders(), getInventoryOverview()]);
  const lowStockItems = inventory.filter((item) => item.isLow);

  return (
    <AuthenticatedShell isAdmin employeeName={employee.name} contentClassName="overflow-hidden">
      <ComprasLayout>
      <div className="mx-auto flex max-w-3xl flex-col gap-4 p-6">
        <PageHeader level={2} title="Órdenes de compra" action={{ href: "/compras/nueva", label: "+ Nueva orden" }} />

        <LowStockCard items={lowStockItems} />

        <Card>
          <CardHeader>
            <CardTitle>Órdenes de compra</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {orders.length === 0 && (
              <p className="text-sm text-muted-foreground">Todavía no hay órdenes.</p>
            )}
            {orders.map((order) => {
              const statusLabel =
                purchaseOrderStatusLabels[order.status as keyof typeof purchaseOrderStatusLabels] ??
                order.status;
              return (
                <Link
                  key={order.id}
                  href={`/compras/${order.id}`}
                  className="-mx-2 flex items-center justify-between rounded-md px-2 py-2 text-sm hover:bg-muted"
                >
                  <div>
                    <p>{order.supplierName}</p>
                    <p className="text-xs text-muted-foreground">
                      {statusLabel} · {order.itemCount} línea{order.itemCount === 1 ? "" : "s"} ·{" "}
                      {formatDate(order.createdAt)}
                    </p>
                  </div>
                  <span>{formatCurrency(order.estimatedTotal)}</span>
                </Link>
              );
            })}
          </CardContent>
        </Card>
      </div>
      </ComprasLayout>
    </AuthenticatedShell>
  );
}
