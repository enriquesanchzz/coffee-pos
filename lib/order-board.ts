import { formatTimeSlot, shortDeliveryDate } from "./delivery-schedule-shared";
import { addDaysToKey } from "./time";

// Pedidos en línea (components/pedidos/online-orders-board.tsx): en qué
// orden se atienden y qué etiquetas llevan. Sin servidor, para probarlo.
type BoardOrder = {
  status: "POR_PAGAR" | "NUEVO" | "LISTO" | "ENTREGADO" | "CANCELADO";
  fulfillment: "RECOGER" | "ENVIO";
  deliveryDate: string | null;
  // Horario elegido, "10:00-12:00".
  deliveryTime?: string | null;
  deliveryFailedAt: string | null;
  createdAt: string;
};

export function isOrderOpen(order: Pick<BoardOrder, "status">) {
  return order.status === "NUEVO" || order.status === "LISTO";
}

export function isOrderFailed(order: BoardOrder) {
  return isOrderOpen(order) && order.deliveryFailedAt !== null;
}

// Su día de entrega ya pasó y nadie lo marcó.
export function isOrderLate(order: BoardOrder, today: string) {
  return isOrderOpen(order) && !isOrderFailed(order) && order.deliveryDate !== null && order.deliveryDate < today;
}

// Primero los no entregados, luego los atrasados y luego por día de entrega.
// Sin día (recoge en tienda, zonas sin reparto fijo) cuenta como hoy.
export function sortOpenOrders<T extends BoardOrder>(orders: T[], today: string): T[] {
  const rank = (o: T) => (isOrderFailed(o) ? 0 : isOrderLate(o, today) ? 1 : 2);
  const day = (o: T) => o.deliveryDate ?? today;
  return [...orders].sort(
    (a, b) => rank(a) - rank(b) || day(a).localeCompare(day(b)) || a.createdAt.localeCompare(b.createdAt)
  );
}

export type ChipTone = "honey" | "ok" | "alert" | "plain";
export type OrderChip = { label: string; tone: ChipTone };

export function orderChips(order: BoardOrder, today: string): OrderChip[] {
  if (order.status === "POR_PAGAR") return [{ label: "Esperando pago", tone: "plain" }];
  if (order.status === "ENTREGADO") return [{ label: "Entregado", tone: "ok" }];
  if (order.status === "CANCELADO") return [{ label: "Cancelado", tone: "plain" }];
  if (isOrderFailed(order)) {
    return [
      { label: "No se pudo entregar", tone: "alert" },
      { label: "Acordar otro día", tone: "plain" },
    ];
  }
  const pickup = order.fulfillment === "RECOGER";
  const status: OrderChip =
    order.status === "NUEVO"
      ? { label: "Nuevo", tone: "honey" }
      : { label: pickup ? "Listo para recoger" : "Listo para entregar", tone: "ok" };
  if (pickup) return order.status === "NUEVO" ? [status, { label: "Recoge en tienda", tone: "plain" }] : [status];
  if (!order.deliveryDate) return [status];
  if (isOrderLate(order, today)) return [status, { label: `Atrasado, era el ${shortDeliveryDate(order.deliveryDate)}`, tone: "alert" }];
  const when =
    order.deliveryDate === today
      ? "hoy"
      : order.deliveryDate === addDaysToKey(today, 1)
        ? "mañana"
        : `el ${shortDeliveryDate(order.deliveryDate)}`;
  return [status, { label: `Entregar ${when}${order.deliveryTime ? `, ${formatTimeSlot(order.deliveryTime)}` : ""}`, tone: "plain" }];
}
