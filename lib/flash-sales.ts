import "server-only";
import { prisma } from "./prisma";
import { recordAudit } from "./audit";
import { STORE_PRODUCT_WHERE } from "./online-store";
import { soldInSales } from "./flash-offers";
import {
  FlashSaleInputError,
  flashSaleState,
  parseFlashSaleInput,
  remainingUnits,
  windowsOverlap,
  type FlashSaleState,
} from "./flash-sales-shared";

// Ofertas relámpago (Promociones → Ofertas relámpago). Lo que ve la tienda
// está en lib/flash-offers.ts.

export type FlashSaleRow = {
  id: string;
  name: string;
  percent: number;
  startsAt: Date;
  endsAt: Date;
  unitLimit: number | null;
  state: FlashSaleState;
  products: { id: string; name: string; sold: number; remaining: number | null }[];
  // Pedidos no cancelados hechos con la oferta.
  orders: number;
  units: number;
  revenue: number;
  discountGiven: number;
};

export type FlashProductOption = { id: string; name: string; minPrice: number };

// Productos que se pueden poner en oferta: los que están en la tienda.
export async function getFlashProductOptions(): Promise<FlashProductOption[]> {
  const products = await prisma.product.findMany({
    where: STORE_PRODUCT_WHERE,
    select: { id: true, name: true, variants: { where: { isActive: true, price: { gt: 0 } }, select: { price: true } } },
    orderBy: { name: "asc" },
  });
  return products
    .filter((p) => p.variants.length > 0)
    .map((p) => ({ id: p.id, name: p.name, minPrice: Math.min(...p.variants.map((v) => v.price.toNumber())) }));
}

export async function listFlashSales(now: Date = new Date()): Promise<FlashSaleRow[]> {
  const sales = await prisma.flashSale.findMany({
    orderBy: [{ startsAt: "desc" }],
    take: 60,
    include: { products: { include: { product: { select: { name: true } } } } },
  });
  const ids = sales.map((s) => s.id);
  const [sold, items] = await Promise.all([
    soldInSales(prisma, ids),
    prisma.onlineOrderItem.findMany({
      where: { flashSaleId: { in: ids }, order: { status: { not: "CANCELADO" } } },
      select: { flashSaleId: true, orderId: true, quantity: true, unitPrice: true, listPrice: true },
    }),
  ]);
  return sales.map((s) => {
    const mine = items.filter((i) => i.flashSaleId === s.id);
    return {
      id: s.id,
      name: s.name,
      percent: s.discountPercent,
      startsAt: s.startsAt,
      endsAt: s.endsAt,
      unitLimit: s.unitLimit,
      state: flashSaleState(s, now),
      products: s.products
        .map((p) => {
          const n = sold.get(`${s.id}:${p.productId}`) ?? 0;
          return { id: p.productId, name: p.product.name, sold: n, remaining: remainingUnits(s.unitLimit, n) };
        })
        .sort((a, b) => a.name.localeCompare(b.name, "es")),
      orders: new Set(mine.map((i) => i.orderId)).size,
      units: mine.reduce((sum, i) => sum + i.quantity, 0),
      revenue: mine.reduce((sum, i) => sum + i.unitPrice.toNumber() * i.quantity, 0),
      discountGiven: mine.reduce((sum, i) => sum + ((i.listPrice?.toNumber() ?? i.unitPrice.toNumber()) - i.unitPrice.toNumber()) * i.quantity, 0),
    };
  });
}

export async function createFlashSale(body: Record<string, unknown>, employeeId: string, now: Date = new Date()) {
  const input = parseFlashSaleInput(body, now);
  const products = await prisma.product.findMany({
    where: { id: { in: input.productIds }, ...STORE_PRODUCT_WHERE },
    select: { id: true, name: true },
  });
  if (products.length !== input.productIds.length) {
    throw new FlashSaleInputError("Algún producto ya no está en la tienda en línea. Vuelve a elegirlos.");
  }
  // Un producto no puede estar en dos ofertas al mismo tiempo.
  const others = await prisma.flashSaleProduct.findMany({
    where: { productId: { in: input.productIds }, flashSale: { cancelledAt: null, endsAt: { gt: now } } },
    select: { productId: true, flashSale: { select: { name: true, startsAt: true, endsAt: true } } },
  });
  const clash = others.find((o) => windowsOverlap(input.startsAt, input.endsAt, o.flashSale.startsAt, o.flashSale.endsAt));
  if (clash) {
    const name = products.find((p) => p.id === clash.productId)?.name ?? "Un producto";
    throw new FlashSaleInputError(`${name} ya está en la oferta "${clash.flashSale.name}" en esas fechas.`);
  }
  const sale = await prisma.flashSale.create({
    data: {
      name: input.name,
      discountPercent: input.discountPercent,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      unitLimit: input.unitLimit,
      createdById: employeeId,
      products: { create: input.productIds.map((productId) => ({ productId })) },
    },
  });
  await recordAudit({
    action: "descuentos.promocion",
    actorId: employeeId,
    entityType: "FlashSale",
    entityId: sale.id,
    summary: `Creó la oferta relámpago "${sale.name}" (−${sale.discountPercent}%, ${products.length} producto${products.length === 1 ? "" : "s"})`,
    details: {
      startsAt: sale.startsAt.toISOString(),
      endsAt: sale.endsAt.toISOString(),
      unitLimit: sale.unitLimit,
      products: products.map((p) => p.name),
    },
  });
  return sale;
}

// Cancelar: deja de aplicar en ese momento. Los pedidos ya hechos
// conservan su precio de oferta.
export async function cancelFlashSale(id: string, employeeId: string, now: Date = new Date()) {
  const sale = await prisma.flashSale.findUnique({ where: { id } });
  if (!sale) throw new FlashSaleInputError("Esa oferta ya no existe.");
  const state = flashSaleState(sale, now);
  if (state === "cancelada" || state === "terminada") throw new FlashSaleInputError("Esa oferta ya terminó.");
  await prisma.flashSale.update({ where: { id }, data: { cancelledAt: now } });
  await recordAudit({
    action: "descuentos.promocion",
    actorId: employeeId,
    entityType: "FlashSale",
    entityId: id,
    summary: `Canceló la oferta relámpago "${sale.name}"`,
  });
}
