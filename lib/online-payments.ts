import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { recordAudit } from "./audit";
import { issueVoucher } from "./vouchers";
import { releaseOrderCoupon } from "./discount-rules";
import { releaseOrderPoints } from "./online-order-points";
import { ClipError, clipReturnOrigin, createCheckout, getCheckout, getRefund, requestRefund, type ClipRefund } from "./clip";
import { LATE_CHECK_DAYS, readCheckout, RELEASE_AFTER_MINUTES } from "./online-payments-shared";
import { notifyOrderWhatsApp } from "./whatsapp-notify";
import { notifyOrderSlack } from "./slack";
import { markCartsOrdered } from "./saved-carts";

// Pago en línea de los pedidos de la tienda, con Clip.
// 1. El pedido nace POR_PAGAR (aparta sus piezas) y el cliente va a la página
//    de Clip.
// 2. syncOnlinePayment le pregunta a Clip cómo va. Es la única forma de dar un
//    pago por bueno: ni el regreso del cliente ni el aviso de Clip (que no va
//    firmado) cuentan como prueba; solo disparan esta consulta.
// 3. Pagado: el pedido pasa a NUEVO y lo pagado queda en su vale, que paga la
//    venta al entregarlo en caja (como los abonos de lib/layaways.ts).
// 4. Vencido: el pedido se cancela y sus piezas vuelven a la tienda.
// 5. Pedido pagado que se cancela: reembolso a la tarjeta.

const MINUTE = 60_000;
export const UNPAID_REASON = "No se completó el pago en línea.";

export class OnlinePaymentError extends Error {}

const message = (err: unknown) => (err instanceof Error ? err.message : "Error desconocido.").slice(0, 300);

// Crea el link de pago de un pedido recién hecho. Si Clip falla, el pedido se
// cancela (el cliente nunca recibió el link) y conserva su carrito.
export async function startOnlinePayment(orderId: string): Promise<string> {
  const order = await prisma.onlineOrder.findUniqueOrThrow({ where: { id: orderId }, include: { onlinePayment: true } });
  const payment = order.onlinePayment!;
  const origin = clipReturnOrigin();
  try {
    if (!origin) throw new ClipError("Falta el dominio público con https (NEXT_PUBLIC_SITE_URL).", null);
    const { id, url } = await createCheckout({
      amount: payment.amount.toNumber(),
      description: `Pedido ${order.folio}`,
      reference: order.folio,
      returnUrl: `${origin}/tienda/pedido/${order.publicToken}`,
      webhookUrl: `${origin}/api/tienda/clip`,
      expiresAt: payment.expiresAt,
    });
    await prisma.onlinePayment.update({ where: { id: payment.id }, data: { clipRequestId: id, checkoutUrl: url } });
    return url;
  } catch (err) {
    console.error(`[clip] link de pago de ${order.folio}:`, message(err));
    await expire(payment.id, orderId, message(err));
    throw new OnlinePaymentError("No pudimos abrir el pago en línea. Intenta de nuevo o elige pagar al recibir.");
  }
}

async function expire(paymentId: string, orderId: string, error: string | null = null) {
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.onlinePayment.updateMany({
      where: { id: paymentId, status: "PENDIENTE" },
      data: { status: "VENCIDO", lastError: error },
    });
    if (count > 0) await cancelUnpaid(tx, orderId);
  });
}

// El cupón o los puntos que apartó el pedido se liberan junto con sus piezas.
async function cancelUnpaid(tx: Prisma.TransactionClient, orderId: string) {
  const { count } = await tx.onlineOrder.updateMany({
    where: { id: orderId, status: "POR_PAGAR" },
    data: { status: "CANCELADO", cancelReason: UNPAID_REASON, closedAt: new Date() },
  });
  if (count > 0) {
    await releaseOrderCoupon(tx, orderId);
    await releaseOrderPoints(tx, orderId);
  }
}

// Clip confirmó el pago. Se reclama con el estado: el aviso, la página del
// pedido y la tarea de fondo pueden llegar a la vez y solo uno lo aplica.
async function settle(paymentId: string, receiptNo: string | null) {
  const result = await prisma.$transaction(async (tx) => {
    const { count } = await tx.onlinePayment.updateMany({
      where: { id: paymentId, status: "PENDIENTE" },
      data: { status: "PAGADO", paidAt: new Date(), receiptNo, lastError: null },
    });
    if (count === 0) return null;
    const payment = await tx.onlinePayment.findUniqueOrThrow({ where: { id: paymentId }, include: { order: true } });
    const { order } = payment;
    const voucher = await issueVoucher(tx, { amount: payment.amount, customerId: order.customerId });
    await tx.onlineOrder.update({ where: { id: order.id }, data: { voucherId: voucher.id } });
    // Si el pedido ya se había liberado, se queda cancelado y aparece en
    // "Por reembolsar": sus piezas pudieron venderse.
    const opened = await tx.onlineOrder.updateMany({ where: { id: order.id, status: "POR_PAGAR" }, data: { status: "NUEVO" } });
    await recordAudit(
      {
        action: "pedidos.pagoEnLinea",
        actorId: null,
        summary: `Pago en línea de $${payment.amount.toFixed(2)} del pedido ${order.folio}${opened.count ? "" : ", que ya estaba cancelado: falta reembolsarlo"}`,
        entityType: "OnlineOrder",
        entityId: order.id,
        details: { monto: payment.amount.toNumber(), recibo: receiptNo },
      },
      tx
    );
    return { orderId: order.id, phone: order.phone, opened: opened.count > 0 };
  });
  if (!result?.opened) return;
  // Hasta que se paga es un pedido de verdad: ahora sí salen los avisos.
  await Promise.all([
    notifyOrderWhatsApp(result.orderId, "RECIBIDO").catch((err) => console.error("[whatsapp] pedido recibido", err)),
    notifyOrderSlack(result.orderId).catch((err) => console.error("[slack] pedido nuevo", err)),
    markCartsOrdered(result.phone).catch((err) => console.error("carrito guardado", err)),
  ]);
}

// Le pregunta a Clip cómo va el pago y aplica la respuesta. minGapMs evita
// repetir la consulta si alguien recarga su página muchas veces.
export async function syncOnlinePayment(where: Prisma.OnlinePaymentWhereUniqueInput, minGapMs = 0): Promise<void> {
  const payment = await prisma.onlinePayment.findUnique({ where, include: { order: { select: { id: true, folio: true } } } });
  if (!payment || payment.status !== "PENDIENTE") return;
  const now = new Date();
  const { count } = await prisma.onlinePayment.updateMany({
    where: {
      id: payment.id,
      status: "PENDIENTE",
      ...(minGapMs ? { OR: [{ lastCheckedAt: null }, { lastCheckedAt: { lt: new Date(now.getTime() - minGapMs) } }] } : {}),
    },
    data: { lastCheckedAt: now },
  });
  if (count === 0) return;

  if (!payment.clipRequestId) {
    // Se cortó antes de recibir el link: el cliente no pudo pagar.
    if (now.getTime() - payment.createdAt.getTime() > 2 * MINUTE) await expire(payment.id, payment.order.id, "No se creó el link de pago.");
    return;
  }
  try {
    const checkout = await getCheckout(payment.clipRequestId);
    const next = readCheckout(checkout, { amount: payment.amount.toNumber(), reference: payment.order.folio });
    if (next === "pagado") return await settle(payment.id, checkout.receiptNo);
    if (next === "vencido") return await expire(payment.id, payment.order.id);
    const error = next === "revisar" ? "Clip reporta un pago que no coincide con el pedido. Revísalo en tu panel de Clip." : null;
    if (error) console.error(`[clip] ${payment.order.folio}: ${error}`);
    await prisma.onlinePayment.updateMany({ where: { id: payment.id, status: "PENDIENTE" }, data: { lastError: error } });
  } catch (err) {
    if (!(err instanceof ClipError)) throw err;
    await prisma.onlinePayment.updateMany({ where: { id: payment.id, status: "PENDIENTE" }, data: { lastError: message(err) } });
  }
  // Sin respuesta final mucho después de vencer: se liberan las piezas y el
  // pago se sigue revisando (ver processOnlinePayments).
  if (now.getTime() - payment.expiresAt.getTime() > RELEASE_AFTER_MINUTES * MINUTE) {
    await prisma.$transaction((tx) => cancelUnpaid(tx, payment.order.id));
  }
}

export type RefundOutcome = { status: "REEMBOLSADO" | "REEMBOLSANDO" | "PAGADO"; error: string | null };

// Reembolso completo de un pedido cancelado, a la tarjeta con que se pagó.
// Clip no reembolsa más de lo cobrado, así que reintentar uno que quedó en
// duda no puede devolver el dinero dos veces.
export async function refundOnlinePayment(orderId: string, actorId: string, reason: string): Promise<RefundOutcome> {
  const payment = await claimRefund(orderId, false);
  if (!payment.receiptNo) {
    return release(payment.id, "Clip no mandó el recibo de este pago: reembólsalo desde tu panel de Clip.");
  }
  let refund: ClipRefund;
  try {
    refund = await requestRefund({ receiptNo: payment.receiptNo, amount: payment.amount.toNumber(), reason: reason.slice(0, 120) });
  } catch (err) {
    if (!(err instanceof ClipError)) throw err;
    // Clip dijo que no: el dinero sigue con la tienda.
    if (err.status !== null && err.status < 500) return release(payment.id, message(err));
    const error = "No sabemos si Clip hizo el reembolso. Revísalo en tu panel de Clip o vuelve a intentarlo.";
    await prisma.onlinePayment.update({ where: { id: payment.id }, data: { lastError: error } });
    return { status: "REEMBOLSANDO", error };
  }
  await prisma.onlinePayment.update({ where: { id: payment.id }, data: { clipRefundId: refund.id } });
  return applyRefund(payment.id, refund, actorId);
}

// "Ya lo reembolsé en Clip": se hizo a mano en el panel.
export async function markRefundedByHand(orderId: string, actorId: string) {
  const payment = await claimRefund(orderId, true);
  await finishRefund(payment.id, actorId, true);
}

// Aparta el reembolso y vacía el vale en la misma transacción, para que ese
// saldo no se gaste en caja mientras se devuelve.
async function claimRefund(orderId: string, byHand: boolean) {
  return prisma.$transaction(async (tx) => {
    const order = await tx.onlineOrder.findUnique({ where: { id: orderId }, include: { onlinePayment: true, voucher: true } });
    const payment = order?.onlinePayment;
    if (!order || !payment) throw new OnlinePaymentError("Ese pedido no tiene un pago en línea.");
    if (order.status !== "CANCELADO") throw new OnlinePaymentError("Primero cancela el pedido.");
    if (payment.status === "REEMBOLSADO") throw new OnlinePaymentError("Ese pago ya se reembolsó.");
    const now = new Date();
    const claimed = await tx.onlinePayment.updateMany({
      where: {
        id: payment.id,
        OR: [
          { status: "PAGADO" },
          // Uno en duda se reintenta pasado un minuto, no con doble clic.
          { status: "REEMBOLSANDO", ...(byHand ? {} : { clipRefundId: null, refundRequestedAt: { lt: new Date(now.getTime() - MINUTE) } }) },
        ],
      },
      data: { status: "REEMBOLSANDO", refundRequestedAt: now, lastError: null },
    });
    if (claimed.count === 0) throw new OnlinePaymentError("El reembolso está en camino. Espera un minuto y recarga la página.");
    if (payment.status === "PAGADO") {
      const emptied = await tx.voucher.updateMany({
        where: { id: order.voucherId ?? "", balance: payment.amount },
        data: { balance: 0 },
      });
      if (emptied.count === 0) {
        throw new OnlinePaymentError("El cliente ya usó parte de ese dinero como saldo a favor: no se puede reembolsar completo.");
      }
    }
    return payment;
  });
}

async function applyRefund(paymentId: string, refund: ClipRefund, actorId: string | null): Promise<RefundOutcome> {
  if (refund.status === "approved") {
    await finishRefund(paymentId, actorId, false);
    return { status: "REEMBOLSADO", error: null };
  }
  if (refund.status === "declined") return release(paymentId, "Clip rechazó el reembolso. Inténtalo más tarde o hazlo desde tu panel de Clip.");
  return { status: "REEMBOLSANDO", error: null };
}

async function finishRefund(paymentId: string, actorId: string | null, byHand: boolean) {
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.onlinePayment.updateMany({
      where: { id: paymentId, status: "REEMBOLSANDO" },
      data: { status: "REEMBOLSADO", refundedAt: new Date(), lastError: null },
    });
    if (count === 0) return;
    const payment = await tx.onlinePayment.findUniqueOrThrow({ where: { id: paymentId }, include: { order: { select: { id: true, folio: true } } } });
    await recordAudit(
      {
        action: "pedidos.reembolso",
        actorId,
        summary: `Reembolso de $${payment.amount.toFixed(2)} del pedido ${payment.order.folio}${byHand ? ", marcado a mano (hecho en Clip)" : ""}`,
        entityType: "OnlineOrder",
        entityId: payment.order.id,
        details: { monto: payment.amount.toNumber(), recibo: payment.receiptNo, aMano: byHand },
      },
      tx
    );
  });
}

// El reembolso no se hizo: el dinero vuelve a contar como saldo del pedido.
async function release(paymentId: string, error: string): Promise<RefundOutcome> {
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.onlinePayment.updateMany({
      where: { id: paymentId, status: "REEMBOLSANDO" },
      data: { status: "PAGADO", clipRefundId: null, lastError: error },
    });
    if (count === 0) return;
    const payment = await tx.onlinePayment.findUniqueOrThrow({ where: { id: paymentId }, include: { order: { select: { voucherId: true } } } });
    await tx.voucher.update({ where: { id: payment.order.voucherId! }, data: { balance: payment.amount } });
  });
  return { status: "PAGADO", error };
}

// Al cobrar en caja un pedido ya pagado, su vale tiene que ir en los pagos:
// si no, al cliente se le cobraría dos veces.
export async function assertOnlinePaymentApplied(
  tx: Prisma.TransactionClient,
  orderId: string,
  payments: { method: string; voucherCode?: string }[]
) {
  const order = await tx.onlineOrder.findUnique({
    where: { id: orderId },
    select: { folio: true, voucher: { select: { code: true, balance: true } }, onlinePayment: { select: { status: true } } },
  });
  if (order?.onlinePayment?.status !== "PAGADO" || !order.voucher || order.voucher.balance.lessThanOrEqualTo(0)) return;
  const { code } = order.voucher;
  if (!payments.some((p) => p.method === "VALE" && p.voucherCode?.trim().toUpperCase() === code)) {
    throw new Error(`El pedido ${order.folio} ya se pagó en línea. Vuelve a cargarlo desde Pedidos en línea para aplicar el pago.`);
  }
}

// Tarea de fondo (lib/online-payments-scheduler.ts), cada minuto. Con esto el
// sistema se entera aunque el aviso de Clip no llegue.
export async function processOnlinePayments(now = new Date()) {
  const oldest = new Date(now.getTime() - LATE_CHECK_DAYS * 24 * 60 * MINUTE);
  await prisma.onlinePayment.updateMany({
    where: { status: "PENDIENTE", createdAt: { lte: oldest }, order: { status: "CANCELADO" } },
    data: { status: "VENCIDO" },
  });
  const pending = await prisma.onlinePayment.findMany({
    where: {
      status: "PENDIENTE",
      createdAt: { gt: oldest },
      OR: [
        { order: { status: "POR_PAGAR" } },
        // Pedidos ya liberados: cada media hora basta.
        { lastCheckedAt: { lt: new Date(now.getTime() - 30 * MINUTE) } },
      ],
    },
    orderBy: { createdAt: "asc" },
    take: 50,
    select: { id: true },
  });
  for (const { id } of pending) {
    await syncOnlinePayment({ id }, 10_000).catch((err) => console.error("[clip] revisar pago", err));
  }
  const refunds = await prisma.onlinePayment.findMany({
    where: { status: "REEMBOLSANDO", clipRefundId: { not: null } },
    orderBy: { refundRequestedAt: "asc" },
    take: 20,
    select: { id: true, clipRefundId: true },
  });
  for (const r of refunds) {
    try {
      await applyRefund(r.id, await getRefund(r.clipRefundId!), null);
    } catch (err) {
      if (!(err instanceof ClipError)) console.error("[clip] revisar reembolso", err);
    }
  }
}
