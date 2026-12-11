import type { PrismaClient } from "@prisma/client";

// Datos de prueba (QA) que quedaron en producción: códigos "QA-…",
// promociones "QA …", órdenes de compra de centavos y ventas con mesa
// "QA-…"/"QAT-…". scripts/archivar-datos-qa.ts los lista y, solo si se
// confirma, los archiva (S5, auditoría del sistema 10/12/2026).

export const isQaCode = (code: string) => /^QA-/i.test(code.trim());
export const isQaPromotion = (name: string) => /^QA\s/i.test(name.trim());
// "QA-99", "QAT-1795…", "QAR-…": prefijo QA + a lo más una letra + guion.
export const isQaTable = (table: string | null) => !!table && /^QA[A-Z]?-/i.test(table.trim());
// Orden de compra "de centavos": su costo estimado total no pasa de $0.05.
export const QA_ORDER_MAX_TOTAL = 0.05;

export type QaData = {
  codes: { id: string; code: string; isActive: boolean; used: boolean }[];
  promotions: { id: string; name: string; isActive: boolean }[];
  purchaseOrders: { id: string; status: string; createdAt: Date; total: number }[];
  sales: { id: string; tableNumber: string; status: string; total: number; createdAt: Date }[];
};

export async function findQaData(db: PrismaClient): Promise<QaData> {
  const [codes, promotions, orders, sales] = await Promise.all([
    db.discountCode.findMany({
      where: { code: { startsWith: "QA-", mode: "insensitive" } },
      select: {
        id: true,
        code: true,
        isActive: true,
        _count: { select: { sales: true } },
      },
      orderBy: { code: "asc" },
    }),
    db.promotion.findMany({
      where: { name: { startsWith: "QA", mode: "insensitive" } },
      select: { id: true, name: true, isActive: true },
      orderBy: { name: "asc" },
    }),
    db.purchaseOrder.findMany({
      select: {
        id: true,
        status: true,
        createdAt: true,
        items: { select: { orderedQuantity: true, estimatedUnitCost: true, receivedQuantity: true, _count: { select: { batches: true } } } },
      },
    }),
    db.sale.findMany({
      where: { tableNumber: { startsWith: "QA", mode: "insensitive" } },
      select: { id: true, tableNumber: true, status: true, total: true, createdAt: true },
      orderBy: { createdAt: "asc" },
    }),
  ]);

  return {
    codes: codes
      .filter((c) => isQaCode(c.code))
      .map((c) => ({ id: c.id, code: c.code, isActive: c.isActive, used: c._count.sales > 0 })),
    promotions: promotions.filter((p) => isQaPromotion(p.name)),
    purchaseOrders: orders
      .map((o) => ({
        id: o.id,
        status: o.status,
        createdAt: o.createdAt,
        total: o.items.reduce((s, i) => s + i.orderedQuantity.toNumber() * i.estimatedUnitCost.toNumber(), 0),
        // Con mercancía recibida no se toca: ya movió inventario.
        received: o.items.some((i) => i.receivedQuantity !== null || i._count.batches > 0),
      }))
      .filter((o) => o.total <= QA_ORDER_MAX_TOTAL && !o.received)
      .map(({ id, status, createdAt, total }) => ({ id, status, createdAt, total })),
    sales: sales
      .filter((s) => isQaTable(s.tableNumber))
      .map((s) => ({ id: s.id, tableNumber: s.tableNumber!, status: s.status, total: s.total.toNumber(), createdAt: s.createdAt })),
  };
}

export const QA_CANCEL_REASON = "Venta de prueba (QA), archivada por scripts/archivar-datos-qa.ts";

// Archiva lo encontrado, todo o nada:
// - Códigos: se borran si ninguna venta los usó; si no, se desactivan.
// - Promociones: se borran (sus variantes se van en cascada).
// - Órdenes de compra de centavos sin nada recibido: se borran.
// - Ventas QA cobradas o abiertas: pasan a CANCELADA con el motivo (no se
//   borran; el inventario que descontaron no se regresa).
export async function archiveQaData(db: PrismaClient, data: QaData) {
  return db.$transaction(async (tx) => {
    let codesDeleted = 0;
    let codesDeactivated = 0;
    for (const code of data.codes) {
      if (code.used) {
        await tx.discountCode.update({ where: { id: code.id }, data: { isActive: false } });
        codesDeactivated++;
      } else {
        await tx.birthdayGrant.updateMany({ where: { discountCodeId: code.id }, data: { discountCodeId: null } });
        await tx.loyaltyTierGrant.updateMany({ where: { discountCodeId: code.id }, data: { discountCodeId: null } });
        await tx.discountCode.delete({ where: { id: code.id } });
        codesDeleted++;
      }
    }
    const promotions = await tx.promotion.deleteMany({ where: { id: { in: data.promotions.map((p) => p.id) } } });
    const orderIds = data.purchaseOrders.map((o) => o.id);
    await tx.purchaseOrderItem.deleteMany({ where: { purchaseOrderId: { in: orderIds } } });
    const orders = await tx.purchaseOrder.deleteMany({ where: { id: { in: orderIds } } });
    const sales = await tx.sale.updateMany({
      where: { id: { in: data.sales.map((s) => s.id) }, status: { not: "CANCELADA" } },
      data: { status: "CANCELADA", cancelledAt: new Date(), cancelReason: QA_CANCEL_REASON },
    });
    return {
      codesDeleted,
      codesDeactivated,
      promotionsDeleted: promotions.count,
      purchaseOrdersDeleted: orders.count,
      salesCancelled: sales.count,
    };
  });
}
