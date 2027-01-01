import Link from "next/link";
import type { Employee } from "@prisma/client";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { getInventoryOverview } from "@/lib/inventory";
import { hasPermission } from "@/lib/permissions";
import { getPurchaseOrders, isPendingOrder } from "@/lib/purchases";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { textActionClass } from "@/components/layout/module-classes";
import { Chip } from "@/components/layout/module-screen";
import { PanelLink, RoutedSplit } from "@/components/layout/routed-split";
import { buttonVariants } from "@/components/ui/button";
import { stockNeedLabel } from "@/lib/stock-status";
import { formatShortDateWithYear } from "@/lib/time";
import { formatCurrency, pluralize, unitLabel } from "@/lib/utils";
import { ComprasHeader } from "./compras-layout";
import { purchaseOrderStatusLabels, purchaseOrderStatusTones } from "./enum-labels";
import { OrderPanel } from "./order-panel";

// Además de las que faltan por recibir; las demás, en "Ver todas".
const RECENT_CLOSED = 8;

export async function canManageOrders(employeeId: string) {
  return (
    (await hasPermission(employeeId, DEFAULT_BRANCH_ID, "ORDEN_COMPRA_CREAR")) ||
    (await hasPermission(employeeId, DEFAULT_BRANCH_ID, "COMPRA_REGISTRAR"))
  );
}

// Órdenes con el detalle de la elegida al lado. La usan /compras (?orden=…) y
// /compras/[id], a donde llega una orden recién creada.
export async function OrdersScreen({
  employee,
  orderId,
  showAll,
}: {
  employee: Pick<Employee, "id" | "name">;
  orderId: string | null;
  showAll: boolean;
}) {
  const [all, inventory, canManage] = await Promise.all([getPurchaseOrders(), getInventoryOverview(), canManageOrders(employee.id)]);
  const pending = all.filter((o) => isPendingOrder(o.status));
  const closed = all.filter((o) => !isPendingOrder(o.status));
  const orders = [...pending, ...(showAll ? closed : closed.filter((o, i) => i < RECENT_CLOSED || o.id === orderId))];
  const lowStock = inventory.filter((i) => i.isLow).sort((a, b) => a.quantity - b.quantity);

  const opened = all.find((o) => o.id === orderId) ?? null;
  const shownId = canManage ? (opened?.id ?? orders[0]?.id ?? null) : null;
  const href = (orden = "", todas = showAll) => {
    const next = new URLSearchParams();
    if (todas) next.set("ver", "todas");
    if (orden) next.set("orden", orden);
    return next.size ? `/compras?${next}` : "/compras";
  };

  return (
    <AuthenticatedShell isAdmin employeeName={employee.name} contentClassName="overflow-hidden">
      <RoutedSplit
        opened={canManage && opened !== null}
        closeHref={href()}
        panelLabel="Orden de compra"
        panel={shownId && <OrderPanel key={shownId} orderId={shownId} employeeId={employee.id} />}
        header={
          <ComprasHeader
            action={
              <Link href="/compras/nueva" aria-label="+ Nueva orden" className={buttonVariants({ className: "min-h-11" })}>
                <span>
                  + <span className="max-md:hidden">Nueva orden</span>
                  <span className="md:hidden">Orden</span>
                </span>
              </Link>
            }
          />
        }
      >
        <section aria-label="Órdenes" className="flex flex-shrink-0 flex-col gap-2 pb-4 pt-3">
          <h2 className="px-1 text-base font-semibold">Órdenes</h2>
          {orders.length === 0 ? (
            <p className="rounded-2xl bg-card p-4 text-base">Todavía no hay órdenes.</p>
          ) : (
            <ul className="divide-y divide-border overflow-hidden rounded-2xl bg-card">
              {orders.map((order) => {
                const row = (
                  <>
                    <span className="min-w-0 flex-1">
                      <span className="block break-words text-base font-medium leading-6">{order.supplierName}</span>
                      <span className="block text-sm text-muted-foreground">
                        {formatShortDateWithYear(order.createdAt)} · {pluralize(order.itemCount, "producto")}
                      </span>
                    </span>
                    <span className="flex flex-shrink-0 flex-col items-end gap-1 md:flex-row-reverse md:items-center md:gap-3">
                      <span className="text-base font-semibold tabular-nums">{formatCurrency(order.estimatedTotal)}</span>
                      <Chip tone={purchaseOrderStatusTones[order.status]}>{purchaseOrderStatusLabels[order.status]}</Chip>
                    </span>
                  </>
                );
                return (
                  <li key={order.id}>
                    {canManage ? (
                      <PanelLink href={href(order.id)} selected={order.id === shownId}>
                        {row}
                      </PanelLink>
                    ) : (
                      <div className="flex min-h-16 items-center gap-3 px-4 py-3">{row}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {!showAll && orders.length < all.length && (
            <Link href={href("", true)} replace scroll={false} className={`${textActionClass} self-start px-1`}>
              Ver todas ({all.length})
            </Link>
          )}
        </section>

        {lowStock.length > 0 && (
          <section aria-label="Hay que pedir" data-testid="stock-bajo" className="flex flex-shrink-0 flex-col gap-2">
            <h2 className="px-1 text-base font-semibold">Hay que pedir</h2>
            <ul className="divide-y divide-border overflow-hidden rounded-2xl bg-card">
              {lowStock.map((item) => (
                <li key={item.id} className="flex min-h-16 items-center justify-between gap-3 px-4 py-2.5">
                  <span className="min-w-0">
                    <span className="block break-words text-base font-medium leading-6">{item.name}</span>
                    <span className="block break-words text-sm text-muted-foreground">
                      <span>{stockNeedLabel(item.quantity, unitLabel(item.baseUnit))}</span>
                      {item.storageLocation && (
                        <>
                          {" · "}
                          <span>📍 {item.storageLocation}</span>
                        </>
                      )}
                    </span>
                  </span>
                  {/* Abre la orden con el insumo ya elegido; no la crea. */}
                  <Link
                    href={`/compras/nueva?insumo=${encodeURIComponent(item.id)}`}
                    aria-label={`Pedir ${item.name}`}
                    className={buttonVariants({ variant: "outline", className: "min-h-11 flex-shrink-0 rounded-xl border-primary dark:border-foreground" })}
                  >
                    Pedir
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </RoutedSplit>
    </AuthenticatedShell>
  );
}
