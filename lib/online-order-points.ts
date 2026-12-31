import type { BusinessUnit, Prisma } from "@prisma/client";
import { redemptionTotal, type RedeemQuote } from "./loyalty-redeem-shared";
import { computeRedemption, earnPercentByVariant, type RedeemableLineInput } from "./loyalty-wallet";
import { acceptedOrderPoints } from "./online-order-price";
import { expireCustomerPoints } from "./loyalty-expiry";

// Puntos en pedidos de la tienda en línea (mismos topes que en caja:
// lib/loyalty-redeem-shared.ts). Funciona como el cupón del pedido:
// - Al pedir se apartan: baja el saldo y queda un movimiento CANJE sin venta
//   con la nota "Pedido <folio>". El pedido guarda cuántos y por cuánto.
// - Si el pedido se cancela o no se paga, regresan (CANCELACION, misma nota).
// - Al cobrarlo en caja vale lo que aceptó; si se quitan piezas, la parte de
//   las que se quedan. El CANJE pasa a la venta y lo que sobre regresa al
//   saldo. Desde ahí la venta se anula o devuelve como
//   cualquier otra (lib/loyalty-wallet.ts revertSaleWallet).
// Los puntos no se combinan con cupones: el carrito ofrece uno u otro.

type Tx = Prisma.TransactionClient;

const UNITS: BusinessUnit[] = ["CAFE", "PET_SHOP"];

export const orderPointsNote = (folio: string) => `Pedido ${folio}`;

// Aparta los puntos del cliente para un pedido nuevo, con el cliente ya
// bloqueado. Regresa lo apartado; lanza el motivo si no se puede.
export async function holdOrderPoints(tx: Tx, customerId: string, folio: string, lines: RedeemableLineInput[]) {
  // Lo vencido no se puede usar.
  await expireCustomerPoints(tx, customerId);
  const { quotes, points, amount } = await computeRedemption(tx, customerId, lines);
  for (const q of quotes) {
    const { count } = await tx.loyaltyBalance.updateMany({
      where: { customerId, program: q.unit, available: { gte: q.points } },
      data: { available: { decrement: q.points } },
    });
    if (count === 0) throw new Error("Tu saldo de puntos cambió. Revisa tu pedido.");
    await tx.loyaltyWalletEntry.create({
      data: { customerId, program: q.unit, points: -q.points, amount: q.amount, reason: "CANJE", note: orderPointsNote(folio) },
    });
  }
  return { points, amount };
}

async function heldEntries(tx: Tx, orderId: string) {
  const order = await tx.onlineOrder.findUnique({ where: { id: orderId }, select: { folio: true, customerId: true, pointsUsed: true } });
  if (!order?.customerId || order.pointsUsed <= 0) return null;
  const entries = await tx.loyaltyWalletEntry.findMany({
    where: { customerId: order.customerId, note: orderPointsNote(order.folio), saleId: null },
  });
  return { order: { ...order, customerId: order.customerId }, entries };
}

// Pedido cancelado o sin pagar: regresan los puntos apartados. Va en la
// transacción que lo cancela; idempotente (solo regresa lo que falte).
export async function releaseOrderPoints(tx: Tx, orderId: string) {
  const held = await heldEntries(tx, orderId);
  if (!held) return;
  const { order, entries } = held;
  for (const unit of UNITS) {
    const net = entries.filter((e) => e.program === unit).reduce((s, e) => s + e.points, 0);
    if (net >= 0) continue;
    await tx.loyaltyBalance.update({
      where: { customerId_program: { customerId: order.customerId, program: unit } },
      data: { available: { increment: -net } },
    });
    await tx.loyaltyWalletEntry.create({
      data: { customerId: order.customerId, program: unit, points: -net, reason: "CANCELACION", note: orderPointsNote(order.folio) },
    });
  }
}

export type OrderPoints = {
  folio: string;
  customerId: string;
  quotes: RedeemQuote[];
  points: number;
  amount: number;
};

// Lo que pagan los puntos del pedido al cobrarlo en caja: lo que el cliente
// aceptó, aunque los topes hayan cambiado desde entonces (pudo pagarse ya en
// línea). Si se quitan piezas, la parte de las que se quedan.
export async function orderPointsFor(tx: Tx, onlineOrderId: string | undefined, sold: { productVariantId: string; quantity: number }[]) {
  if (!onlineOrderId) return null;
  const order = await tx.onlineOrder.findUnique({
    where: { id: onlineOrderId },
    select: {
      folio: true,
      status: true,
      customerId: true,
      pointsUsed: true,
      items: {
        select: {
          productVariantId: true,
          unitPrice: true,
          listPrice: true,
          quantity: true,
          productVariant: { select: { product: { select: { category: { select: { businessUnit: true } } } } } },
        },
      },
    },
  });
  if (!order?.customerId || order.pointsUsed <= 0 || (order.status !== "NUEVO" && order.status !== "LISTO")) return null;
  const [entries, percents] = await Promise.all([
    tx.loyaltyWalletEntry.findMany({
      where: { customerId: order.customerId, note: orderPointsNote(order.folio), saleId: null },
      select: { program: true, points: true, amount: true },
    }),
    earnPercentByVariant(tx, order.items.map((i) => i.productVariantId)),
  ]);
  const quotes = UNITS.flatMap<RedeemQuote>((unit) => {
    const own = entries.filter((e) => e.program === unit);
    const held = {
      points: -own.reduce((s, e) => s + e.points, 0),
      amount: own.reduce((s, e) => s + e.amount.toNumber(), 0),
    };
    if (held.points <= 0) return [];
    const items = order.items
      .filter((i) => i.productVariant.product.category.businessUnit === unit)
      .map((i) => ({
        productVariantId: i.productVariantId,
        unitPrice: i.unitPrice.toNumber(),
        quantity: i.quantity,
        // Las ofertas y lo excluido del programa no se pagan con puntos.
        eligible: i.listPrice === null && (percents.get(i.productVariantId) ?? 100) > 0,
      }));
    const used = acceptedOrderPoints(held, items, sold);
    if (used.points <= 0) return [];
    return [{ unit, base: 0, available: held.points, maxAmount: held.amount, reason: null, belowMinimum: null, ...used }];
  });
  return { folio: order.folio, customerId: order.customerId, quotes, ...redemptionTotal(quotes) } satisfies OrderPoints;
}

// Cobro del pedido en caja: el CANJE apartado pasa a la venta con lo que
// se usó y lo que sobre regresa al saldo.
export async function settleOrderPoints(tx: Tx, orderId: string, saleId: string, used: OrderPoints) {
  const held = await heldEntries(tx, orderId);
  if (!held) return;
  const { order, entries } = held;
  for (const unit of UNITS) {
    const unitEntries = entries.filter((e) => e.program === unit);
    const heldPoints = -unitEntries.reduce((s, e) => s + e.points, 0);
    if (heldPoints <= 0) continue;
    const quote = used.quotes.find((q) => q.unit === unit);
    const usePoints = Math.min(heldPoints, quote?.points ?? 0);
    const back = heldPoints - usePoints;
    if (back > 0) {
      await tx.loyaltyBalance.update({
        where: { customerId_program: { customerId: order.customerId, program: unit } },
        data: { available: { increment: back } },
      });
    }
    // Un solo movimiento por negocio en la venta, con lo que de verdad pagó.
    await tx.loyaltyWalletEntry.deleteMany({ where: { id: { in: unitEntries.map((e) => e.id) } } });
    if (usePoints > 0) {
      await tx.loyaltyWalletEntry.create({
        data: {
          customerId: order.customerId,
          program: unit,
          points: -usePoints,
          amount: quote?.amount ?? 0,
          reason: "CANJE",
          saleId,
          note: orderPointsNote(order.folio),
        },
      });
    }
  }
}
