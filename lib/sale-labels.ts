import type { PaymentMethod, SaleOrderType } from "@prisma/client";
import { PAYMENT_METHOD_LABELS } from "./settings-shared";

export const ORDER_TYPE_LABELS: Record<SaleOrderType, string> = {
  CONSUMO_LOCAL: "Mesa",
  PARA_LLEVAR: "Para llevar",
  DOMICILIO: "A domicilio",
};

// "Mesa 4", "Para llevar".
export function orderTypeLabel(sale: { orderType: SaleOrderType; tableNumber: string | null }) {
  return `${ORDER_TYPE_LABELS[sale.orderType]}${sale.tableNumber ? ` ${sale.tableNumber}` : ""}`;
}

export function methodsLabel(methods: PaymentMethod[]) {
  return Array.from(new Set(methods))
    .map((m) => PAYMENT_METHOD_LABELS[m])
    .join(" + ");
}
