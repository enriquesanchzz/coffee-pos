"use server";

import { revalidatePath } from "next/cache";
import { safeAction } from "@/lib/safe-action";
import { prisma } from "@/lib/prisma";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { assertSessionEmployee } from "@/lib/session";
import { hasPermission, requirePermission } from "@/lib/permissions";
import { CUSTOMER_OPTION_INCLUDE, toCustomerOption, type CustomerOption } from "@/lib/customers";
import { notifyOrderWhatsApp } from "@/lib/whatsapp-notify";
import { cleanFailReason, DELIVERY_HORIZON_DAYS, isDateKey } from "@/lib/delivery-schedule-shared";
import { releaseOrderCoupon } from "@/lib/discount-rules";
import { releaseOrderPoints } from "@/lib/online-order-points";
import { todayKey } from "@/lib/delivery-schedule";
import { addDaysToKey } from "@/lib/time";
import { refundOnlinePayment, markRefundedByHand, type RefundOutcome } from "@/lib/online-payments";
import { countWebSignups } from "@/lib/web-signups";
import { countOrders, deliveryVariantIdFor, listOnlineOrders, ORDER_INCLUDE, OPEN_ORDER_STATUSES, toOrderView, type OnlineOrderView } from "@/lib/online-store";

// Pedidos de la tienda en línea, del lado de caja (cualquiera que venda:
// VENTA_REALIZAR). Ver lib/online-store.ts.

async function requireSeller(employeeId: string) {
  await assertSessionEmployee(employeeId);
  await requirePermission(employeeId, DEFAULT_BRANCH_ID, "VENTA_REALIZAR");
}

function revalidateOrders() {
  revalidatePath("/pedidos");
  revalidatePath("/pedidos/ruta");
  revalidatePath("/pos");
}

// El WhatsApp automático nunca hace fallar la acción: si no sale, la
// tarjeta del pedido lo muestra y ofrece mandarlo a mano.
async function notifyQuietly(orderId: string, stage: "LISTO" | "CANCELADO") {
  try {
    await notifyOrderWhatsApp(orderId, stage);
  } catch (err) {
    console.error(`[whatsapp] pedido ${stage}`, err);
  }
}

// Aviso en toda la app (components/layout/online-orders-context.tsx, cada
// 15 s y al volver a la pestaña). registros: clientes que se registraron en
// línea y esperan que alguien confirme su teléfono.
export const getOnlineOrderCounts = safeAction(async function getOnlineOrderCounts(input: { employeeId: string }) {
  await requireSeller(input.employeeId);
  const canConfirm = await hasPermission(input.employeeId, DEFAULT_BRANCH_ID, "CLIENTE_CONFIGURAR");
  const [orders, registros] = await Promise.all([countOrders(), canConfirm ? countWebSignups() : 0]);
  return { ...orders, registros };
});

// Panel rápido del POS: los pedidos por atender (nuevos y listos), del más
// viejo al más nuevo.
export const listOpenOnlineOrders = safeAction(async function listOpenOnlineOrders(input: {
  employeeId: string;
}): Promise<OnlineOrderView[]> {
  await requireSeller(input.employeeId);
  return listOnlineOrders("abiertos");
});

export const markOnlineOrderReady = safeAction(async function markOnlineOrderReady(input: {
  employeeId: string;
  orderId: string;
}): Promise<OnlineOrderView> {
  await requireSeller(input.employeeId);
  const { count } = await prisma.onlineOrder.updateMany({
    where: { id: input.orderId, kind: "PEDIDO", status: "NUEVO" },
    data: { status: "LISTO", readyAt: new Date() },
  });
  if (count === 0) throw new Error("Ese pedido ya no está como nuevo; recarga la lista.");
  await notifyQuietly(input.orderId, "LISTO");
  revalidateOrders();
  return toOrderView(await prisma.onlineOrder.findUniqueOrThrow({ where: { id: input.orderId }, include: ORDER_INCLUDE }));
});

// refund: null si no se pagó en línea.
export const cancelOnlineOrder = safeAction(async function cancelOnlineOrder(input: {
  employeeId: string;
  orderId: string;
  reason: string;
}): Promise<{ order: OnlineOrderView; refund: RefundOutcome | null }> {
  await requireSeller(input.employeeId);
  const reason = input.reason.trim();
  if (!reason) throw new Error("Escribe el motivo: el cliente lo ve en su pedido.");
  if (reason.length > 200) throw new Error("El motivo puede tener hasta 200 caracteres.");
  const paid = await prisma.onlinePayment.findFirst({ where: { orderId: input.orderId, status: "PAGADO" }, select: { id: true } });
  // Devolver dinero pide el mismo permiso que anular una venta.
  if (paid) await requirePermission(input.employeeId, DEFAULT_BRANCH_ID, "VENTA_CANCELAR");
  const cancelled = await prisma.$transaction(async (tx) => {
    const { count } = await tx.onlineOrder.updateMany({
      where: { id: input.orderId, kind: "PEDIDO", status: { in: [...OPEN_ORDER_STATUSES] } },
      data: { status: "CANCELADO", cancelReason: reason, closedAt: new Date() },
    });
    // Su cupón o sus puntos vuelven a estar disponibles.
    if (count > 0) {
      await releaseOrderCoupon(tx, input.orderId);
      await releaseOrderPoints(tx, input.orderId);
    }
    return count > 0;
  });
  if (!cancelled) throw new Error("Ese pedido ya se cobró o se canceló; recarga la lista.");
  // El pedido ya quedó cancelado: si el reembolso falla, se reintenta desde
  // la pestaña "Pagos en línea".
  const refund = paid ? await refundOnlinePayment(input.orderId, input.employeeId, reason) : null;
  await notifyQuietly(input.orderId, "CANCELADO");
  revalidateOrders();
  const order = toOrderView(await prisma.onlineOrder.findUniqueOrThrow({ where: { id: input.orderId }, include: ORDER_INCLUDE }));
  return { order, refund };
});

// Pedido cancelado que sigue pagado: reintentar el reembolso con Clip, o
// marcarlo como hecho si se reembolsó desde el panel de Clip.
export const refundOnlineOrder = safeAction(async function refundOnlineOrder(input: {
  employeeId: string;
  orderId: string;
  byHand: boolean;
}): Promise<RefundOutcome> {
  await requireSeller(input.employeeId);
  await requirePermission(input.employeeId, DEFAULT_BRANCH_ID, "VENTA_CANCELAR");
  let result: RefundOutcome = { status: "REEMBOLSADO", error: null };
  if (input.byHand) await markRefundedByHand(input.orderId, input.employeeId);
  else result = await refundOnlinePayment(input.orderId, input.employeeId, "Pedido cancelado");
  revalidateOrders();
  return result;
});

// "No se pudo entregar" (entregas programadas): el pedido sigue abierto con
// el motivo, que el cliente ve en su página; se cuenta el intento.
export const markOnlineOrderDeliveryFailed = safeAction(async function markOnlineOrderDeliveryFailed(input: {
  employeeId: string;
  orderId: string;
  reason: string;
}): Promise<OnlineOrderView> {
  await requireSeller(input.employeeId);
  const reason = cleanFailReason(input.reason);
  const { count } = await prisma.onlineOrder.updateMany({
    where: { id: input.orderId, kind: "PEDIDO", fulfillment: "ENVIO", status: { in: [...OPEN_ORDER_STATUSES] } },
    data: { deliveryFailedAt: new Date(), deliveryFailReason: reason, deliveryAttempts: { increment: 1 } },
  });
  if (count === 0) throw new Error("Ese pedido ya no está abierto o no es con envío; recarga la lista.");
  revalidateOrders();
  return toOrderView(await prisma.onlineOrder.findUniqueOrThrow({ where: { id: input.orderId }, include: ORDER_INCLUDE }));
});

// Reprogramar: nueva fecha de entrega (de hoy a DELIVERY_HORIZON_DAYS días),
// cualquiera que acuerde con el cliente; limpia el "no se pudo entregar".
export const rescheduleOnlineOrderDelivery = safeAction(async function rescheduleOnlineOrderDelivery(input: {
  employeeId: string;
  orderId: string;
  date: string;
}): Promise<OnlineOrderView> {
  await requireSeller(input.employeeId);
  const today = todayKey();
  if (!isDateKey(input.date) || input.date < today || input.date > addDaysToKey(today, DELIVERY_HORIZON_DAYS)) {
    throw new Error(`Elige una fecha de hoy a ${DELIVERY_HORIZON_DAYS} días.`);
  }
  const { count } = await prisma.onlineOrder.updateMany({
    where: { id: input.orderId, kind: "PEDIDO", fulfillment: "ENVIO", status: { in: [...OPEN_ORDER_STATUSES] } },
    data: { deliveryDate: input.date, deliveryFailedAt: null, deliveryFailReason: null },
  });
  if (count === 0) throw new Error("Ese pedido ya no está abierto o no es con envío; recarga la lista.");
  revalidateOrders();
  return toOrderView(await prisma.onlineOrder.findUniqueOrThrow({ where: { id: input.orderId }, include: ORDER_INCLUDE }));
});

export type OnlineOrderForPos = {
  order: OnlineOrderView;
  lines: {
    productVariantId: string;
    productName: string;
    variantName: string;
    imageUrl: string | null;
    unitBasePrice: number;
    quantity: number;
  }[];
  customer: CustomerOption | null;
  // Lo que ya pagó, en el vale que paga al entregar: abonos de un apartado
  // (lib/layaways.ts) o pago en línea (lib/online-payments.ts).
  prepaid: { voucherCode: string; paid: number; online: boolean } | null;
};

// "Cobrar en caja": lo que el POS carga en la comanda. El precio es el del
// pedido o el actual si bajó (createSale cobra lo mismo, ver
// lib/online-order-price.ts); el envío entra como el producto "Envío a
// domicilio" si el pedido lo lleva, con la tarifa del pedido.
export const loadOnlineOrderForPos = safeAction(async function loadOnlineOrderForPos(input: {
  employeeId: string;
  orderId: string;
}): Promise<OnlineOrderForPos> {
  await requireSeller(input.employeeId);
  const order = await prisma.onlineOrder.findUnique({ where: { id: input.orderId }, include: { ...ORDER_INCLUDE, voucher: true } });
  if (!order) throw new Error("No se encontró el pedido.");
  const noun = order.kind === "APARTADO" ? "apartado" : "pedido";
  if (order.status === "POR_PAGAR") throw new Error("Ese pedido todavía espera su pago en línea.");
  if (order.status !== "NUEVO" && order.status !== "LISTO") {
    throw new Error(order.status === "ENTREGADO" ? `Ese ${noun} ya se cobró.` : `Ese ${noun} está cancelado.`);
  }
  const variantIds = order.items.map((i) => i.productVariantId);
  const deliveryVariantId = deliveryVariantIdFor(order);
  if (order.deliveryFee.gt(0)) variantIds.push(deliveryVariantId);
  const variants = await prisma.productVariant.findMany({ where: { id: { in: variantIds } }, include: { product: true } });
  const byId = new Map(variants.map((v) => [v.id, v]));
  // Con cupón se cobra exactamente el precio aceptado (lib/online-order-price.ts).
  const priceOf = (current: number | undefined, ordered: number) =>
    current === undefined || order.discountTotal.gt(0) ? ordered : Math.min(current, ordered);
  const lines = order.items.map((item) => {
    const v = byId.get(item.productVariantId);
    return {
      productVariantId: item.productVariantId,
      productName: item.productName,
      variantName: item.variantName,
      imageUrl: v?.product.imageUrl ?? null,
      unitBasePrice: priceOf(v?.price.toNumber(), item.unitPrice.toNumber()),
      quantity: item.quantity,
    };
  });
  const delivery = byId.get(deliveryVariantId);
  if (order.deliveryFee.gt(0) && delivery) {
    lines.push({
      productVariantId: delivery.id,
      productName: delivery.product.name,
      variantName: delivery.name,
      imageUrl: null,
      unitBasePrice: priceOf(delivery.price.toNumber(), order.deliveryFee.toNumber()),
      quantity: 1,
    });
  }
  const customer = order.customerId
    ? await prisma.customer.findUnique({ where: { id: order.customerId }, include: CUSTOMER_OPTION_INCLUDE })
    : null;
  const prepaid = order.voucher
    ? { voucherCode: order.voucher.code, paid: order.voucher.balance.toNumber(), online: order.kind === "PEDIDO" }
    : null;
  return { order: toOrderView(order), lines, customer: customer ? toCustomerOption(customer) : null, prepaid };
});
