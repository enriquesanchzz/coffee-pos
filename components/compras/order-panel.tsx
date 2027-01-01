import { getActiveSuppliers, getIngredientOptions, getPurchaseOrderDetail, getSupplierCostMap, isPendingOrder } from "@/lib/purchases";
import { BigAmount } from "@/components/layout/module-screen";
import { PanelSection } from "@/components/layout/panel-section";
import { RoutedPanel } from "@/components/layout/routed-split";
import { formatShortDateWithYear } from "@/lib/time";
import { roundQty } from "@/lib/units";
import { formatCurrency, formatUnitCost, pluralize } from "@/lib/utils";
import { purchaseOrderStatusLabels, unitLabels } from "./enum-labels";
import { EditOrderActions, ReceiveOrderButton } from "./order-actions";

export async function OrderPanel({ orderId, employeeId }: { orderId: string; employeeId: string }) {
  const order = await getPurchaseOrderDetail(orderId);
  const editable = order.status === "CREADA";
  const [suppliers, ingredients, supplierCosts] = editable
    ? await Promise.all([getActiveSuppliers(), getIngredientOptions(), getSupplierCostMap()])
    : [[], [], {}];
  // Ya recibida: lo que llegó a su costo real.
  const received = order.status === "PROVEIDA";
  const items = order.items.map((item) => {
    const cost = received ? (item.actualUnitCost ?? item.estimatedUnitCost) : item.estimatedUnitCost;
    return {
      ...item,
      size: item.unitsPerPresentation ?? 1,
      unitName: item.presentationName ?? unitLabels[item.unit as keyof typeof unitLabels] ?? item.unit,
      cost,
      total: cost * (received ? (item.receivedQuantity ?? item.orderedQuantity) : item.orderedQuantity),
    };
  });

  return (
    <RoutedPanel
      title={order.supplierName}
      folio={purchaseOrderStatusLabels[order.status]}
      actions={isPendingOrder(order.status) && <ReceiveOrderButton employeeId={employeeId} order={order} />}
    >
      <BigAmount
        label={received ? "Total recibido" : "Total de la orden"}
        value={formatCurrency(items.reduce((sum, i) => sum + i.total, 0))}
        note={[formatShortDateWithYear(order.createdAt), pluralize(items.length, "producto")].join(" · ")}
      />
      <PanelSection title="Pedido">
        <ul className="-mt-3 divide-y divide-border">
          {items.map((item) => (
            <li key={item.id} className="flex justify-between gap-4 py-2.5">
              <span className="min-w-0 break-words">
                <span className="block text-base">{item.ingredientName}</span>
                <span className="block text-sm text-muted-foreground">
                  {roundQty(item.orderedQuantity / item.size)} {item.unitName}
                  {(item.receivedQuantity !== null || received) && ` · ${roundQty((item.receivedQuantity ?? 0) / item.size)} recibido`}
                </span>
              </span>
              <span className="flex-shrink-0 text-right">
                <span className="block text-base tabular-nums">{formatCurrency(item.total)}</span>
                <span className="block text-sm text-muted-foreground">{formatUnitCost(item.cost * item.size)} c/u</span>
              </span>
            </li>
          ))}
        </ul>
      </PanelSection>
      {editable && (
        <EditOrderActions
          employeeId={employeeId}
          order={order}
          suppliers={suppliers}
          ingredients={ingredients}
          supplierCostsBySupplier={supplierCosts}
        />
      )}
    </RoutedPanel>
  );
}
