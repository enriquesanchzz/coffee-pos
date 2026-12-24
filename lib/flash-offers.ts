import "server-only";
import type { Prisma, PrismaClient } from "@prisma/client";
import { remainingUnits } from "./flash-sales-shared";

type Db = Prisma.TransactionClient | PrismaClient;

// Oferta relámpago vigente de un producto (lib/flash-sales-shared.ts).
// remaining: piezas que quedan en oferta (null = sin tope). Un producto que
// ya agotó su tope no viene: vuelve a su precio.
export type FlashOffer = {
  saleId: string;
  name: string;
  percent: number;
  endsAt: Date;
  remaining: number | null;
};

// Piezas pedidas en oferta por oferta y producto (pedidos no cancelados).
async function soldInSales(db: Db, saleIds: string[]) {
  const sold = new Map<string, number>();
  if (saleIds.length === 0) return sold;
  const items = await db.onlineOrderItem.findMany({
    where: { flashSaleId: { in: saleIds }, order: { status: { not: "CANCELADO" } } },
    select: { flashSaleId: true, quantity: true, productVariant: { select: { productId: true } } },
  });
  for (const i of items) {
    const key = `${i.flashSaleId}:${i.productVariant.productId}`;
    sold.set(key, (sold.get(key) ?? 0) + i.quantity);
  }
  return sold;
}

// Ofertas vigentes ahora para estos productos. Si por algo hubiera dos
// (Administración no deja encimarlas), gana el mayor descuento.
export async function activeFlashOffers(db: Db, productIds: string[], now: Date = new Date()): Promise<Map<string, FlashOffer>> {
  const offers = new Map<string, FlashOffer>();
  if (productIds.length === 0) return offers;
  const rows = await db.flashSaleProduct.findMany({
    where: {
      productId: { in: productIds },
      flashSale: { cancelledAt: null, startsAt: { lte: now }, endsAt: { gt: now } },
    },
    select: {
      productId: true,
      flashSale: { select: { id: true, name: true, discountPercent: true, endsAt: true, unitLimit: true } },
    },
  });
  const limited = [...new Set(rows.filter((r) => r.flashSale.unitLimit !== null).map((r) => r.flashSale.id))];
  const sold = await soldInSales(db, limited);
  for (const { productId, flashSale: s } of rows) {
    const remaining = remainingUnits(s.unitLimit, sold.get(`${s.id}:${productId}`) ?? 0);
    if (remaining === 0) continue;
    const prev = offers.get(productId);
    if (prev && prev.percent >= s.discountPercent) continue;
    offers.set(productId, { saleId: s.id, name: s.name, percent: s.discountPercent, endsAt: s.endsAt, remaining });
  }
  return offers;
}

export { soldInSales };
