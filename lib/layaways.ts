import "server-only";
import { Prisma, type PaymentMethod } from "@prisma/client";
import { prisma } from "./prisma";
import { recordAudit } from "./audit";
import { issueVoucher } from "./vouchers";
import { availableByVariant, randomFolio, variantLabel } from "./online-store";
import { abonoError, dueDateFrom, daysLeft, LAYAWAY_METHODS, remainingBalance } from "./layaways-shared";

// Apartados: la caja aparta piezas de Pet Shop para un cliente, que las
// paga en abonos y se las lleva al liquidar.
// - Es un OnlineOrder con kind APARTADO: mientras está NUEVO aparta sus
//   piezas (la tienda y la caja ya no las ofrecen) y se entrega cobrándolo
//   en caja (/pos?pedido=<id>), como un pedido en línea.
// - Los abonos se juntan en un vale (Voucher) que solo sirve para ese
//   apartado; al entregarlo, el vale paga lo abonado y en caja se cobra lo
//   que falte. Si se cancela, el vale queda como saldo a favor del cliente.
// - Abono en efectivo: INGRESO en la caja del turno (el corte cuadra). Con
//   tarjeta o transferencia: cuenta en Conciliación de pagos.

type Tx = Prisma.TransactionClient;

export class LayawayError extends Error {}

export type LayawayPaymentInput = { method: PaymentMethod; amount: number; note?: string };

const LAYAWAY_VARIANT_WHERE = {
  isActive: true,
  stockItemId: { not: null },
  price: { gt: 0 },
  product: { isActive: true, type: "REVENTA_DIRECTA", category: { businessUnit: "PET_SHOP" } },
} satisfies Prisma.ProductVariantWhereInput;

function assertMethod(method: string): asserts method is (typeof LAYAWAY_METHODS)[number] {
  if (!(LAYAWAY_METHODS as readonly string[]).includes(method)) throw new LayawayError("Forma de pago inválida para un abono.");
}

async function openShift(tx: Tx, shiftId: string) {
  const shift = await tx.shift.findUnique({ where: { id: shiftId } });
  if (!shift || shift.status !== "ABIERTO") throw new LayawayError("Para recibir abonos hace falta un turno de caja abierto.");
  return shift;
}

// Guarda el abono, lo suma al vale y, si es efectivo, lo mete a la caja.
async function savePayment(
  tx: Tx,
  input: { orderId: string; folio: string; voucherId: string; shiftId: string; employeeId: string; payment: LayawayPaymentInput }
) {
  const amount = new Prisma.Decimal(input.payment.amount).toDecimalPlaces(2);
  const note = input.payment.note?.trim().slice(0, 120) || null;
  const cashMovement =
    input.payment.method === "EFECTIVO"
      ? await tx.cashMovement.create({
          data: {
            shiftId: input.shiftId,
            employeeId: input.employeeId,
            type: "INGRESO",
            amount,
            reason: `Abono del apartado ${input.folio}`,
          },
        })
      : null;
  await tx.layawayPayment.create({
    data: {
      orderId: input.orderId,
      method: input.payment.method,
      amount,
      note,
      shiftId: input.shiftId,
      employeeId: input.employeeId,
      cashMovementId: cashMovement?.id ?? null,
    },
  });
  await tx.voucher.update({
    where: { id: input.voucherId },
    data: { amount: { increment: amount }, balance: { increment: amount } },
  });
}

async function serializable<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await prisma.$transaction(fn, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (err) {
      const code = err && typeof err === "object" && "code" in err ? (err as { code: string }).code : null;
      if ((code === "P2034" || code === "P2002") && attempt < 3) continue;
      throw err;
    }
  }
}

export async function createLayaway(input: {
  employeeId: string;
  shiftId: string;
  customerId: string;
  items: { productVariantId: string; quantity: number }[];
  payment: LayawayPaymentInput;
}) {
  assertMethod(input.payment.method);
  const quantities = new Map<string, number>();
  for (const item of input.items ?? []) {
    const qty = Number(item?.quantity);
    if (typeof item?.productVariantId !== "string" || !Number.isInteger(qty) || qty < 1 || qty > 50) {
      throw new LayawayError("Revisa las cantidades.");
    }
    quantities.set(item.productVariantId, (quantities.get(item.productVariantId) ?? 0) + qty);
  }
  if (quantities.size === 0) throw new LayawayError("Agrega al menos un producto para apartar.");
  if (quantities.size > 30) throw new LayawayError("Máximo 30 productos distintos por apartado.");

  const result = await serializable(async (tx) => {
    const shift = await openShift(tx, input.shiftId);
    const customer = await tx.customer.findUnique({ where: { id: input.customerId } });
    if (!customer) throw new LayawayError("Elige al cliente del apartado.");
    const variants = await tx.productVariant.findMany({
      where: { id: { in: [...quantities.keys()] }, ...LAYAWAY_VARIANT_WHERE },
      include: { product: true },
    });
    if (variants.length !== quantities.size) {
      throw new LayawayError("Solo se apartan productos de Pet Shop con inventario (sin bebidas ni preparados).");
    }
    const available = await availableByVariant(tx, variants);
    let subtotal = new Prisma.Decimal(0);
    for (const v of variants) {
      const qty = quantities.get(v.id)!;
      const left = available.get(v.id) ?? 0;
      if (qty > left) {
        const label = variantLabel(v.product.name, v.name);
        throw new LayawayError(left === 0 ? `No hay ${label} disponible para apartar.` : `De ${label} solo hay ${left} disponibles.`);
      }
      subtotal = subtotal.add(v.price.mul(qty));
    }
    const error = abonoError({ amount: input.payment.amount, total: subtotal.toNumber(), paid: 0, first: true });
    if (error) throw new LayawayError(error);

    const voucher = await issueVoucher(tx, { amount: new Prisma.Decimal(0), customerId: customer.id });
    // El plazo es el de Configuración → Caja, nunca el del navegador.
    const { layawayDays } = await tx.branch.findUniqueOrThrow({ where: { id: shift.branchId }, select: { layawayDays: true } });
    const dueAt = dueDateFrom(new Date(), layawayDays);
    const order = await tx.onlineOrder.create({
      data: {
        folio: randomFolio("APT"),
        kind: "APARTADO",
        fulfillment: "RECOGER",
        customerId: customer.id,
        name: customer.name,
        phone: customer.phone ?? "",
        subtotal,
        dueAt,
        createdById: input.employeeId,
        voucherId: voucher.id,
        items: {
          create: variants.map((v) => ({
            productVariantId: v.id,
            productName: v.product.name,
            variantName: v.name,
            unitPrice: v.price,
            quantity: quantities.get(v.id)!,
          })),
        },
      },
    });
    await savePayment(tx, {
      orderId: order.id,
      folio: order.folio,
      voucherId: voucher.id,
      shiftId: shift.id,
      employeeId: input.employeeId,
      payment: input.payment,
    });
    await recordAudit(
      {
        action: "apartados.crear",
        actorId: input.employeeId,
        summary: `Apartado ${order.folio} de ${customer.name} por $${subtotal.toFixed(2)}, anticipo $${input.payment.amount.toFixed(2)}`,
        entityType: "OnlineOrder",
        entityId: order.id,
        branchId: shift.branchId,
        details: { total: subtotal.toNumber(), abono: input.payment.amount, forma: input.payment.method, plazo: layawayDays },
      },
      tx
    );
    return {
      id: order.id,
      folio: order.folio,
      customer: { name: customer.name, phone: customer.phone },
      total: subtotal.toNumber(),
      paid: input.payment.amount,
      remaining: remainingBalance(subtotal.toNumber(), input.payment.amount),
      dueAt: dueAt.toISOString(),
    };
  });
  return result;
}

export async function addLayawayPayment(input: { employeeId: string; shiftId: string; orderId: string; payment: LayawayPaymentInput }) {
  assertMethod(input.payment.method);
  return serializable(async (tx) => {
    const shift = await openShift(tx, input.shiftId);
    const order = await tx.onlineOrder.findUnique({ where: { id: input.orderId }, include: { layawayPayments: true } });
    if (!order || order.kind !== "APARTADO" || !order.voucherId) throw new LayawayError("No se encontró el apartado.");
    if (order.status !== "NUEVO" && order.status !== "LISTO") {
      throw new LayawayError(order.status === "ENTREGADO" ? "Ese apartado ya se entregó." : "Ese apartado está cancelado.");
    }
    const paid = order.layawayPayments.reduce((s, p) => s + p.amount.toNumber(), 0);
    const total = order.subtotal.toNumber();
    const error = abonoError({ amount: input.payment.amount, total, paid, first: false });
    if (error) throw new LayawayError(error);
    await savePayment(tx, {
      orderId: order.id,
      folio: order.folio,
      voucherId: order.voucherId,
      shiftId: shift.id,
      employeeId: input.employeeId,
      payment: input.payment,
    });
    const remaining = remainingBalance(total, paid + input.payment.amount);
    await recordAudit(
      {
        action: "apartados.abono",
        actorId: input.employeeId,
        summary: `Abono de $${input.payment.amount.toFixed(2)} al apartado ${order.folio}; resta $${remaining.toFixed(2)}`,
        entityType: "OnlineOrder",
        entityId: order.id,
        branchId: shift.branchId,
        details: { abono: input.payment.amount, forma: input.payment.method, resta: remaining },
      },
      tx
    );
    return { folio: order.folio, remaining };
  });
}

// Cancelar: libera las piezas; lo abonado queda en el vale como saldo a
// favor del cliente (se cobra en caja con su código).
export async function cancelLayaway(input: { employeeId: string; orderId: string; reason: string }) {
  const reason = input.reason?.trim().slice(0, 200);
  if (!reason) throw new LayawayError("Escribe por qué se cancela el apartado.");
  return prisma.$transaction(async (tx) => {
    const order = await tx.onlineOrder.findUnique({ where: { id: input.orderId }, include: { voucher: true } });
    if (!order || order.kind !== "APARTADO") throw new LayawayError("No se encontró el apartado.");
    const { count } = await tx.onlineOrder.updateMany({
      where: { id: order.id, status: { in: ["NUEVO", "LISTO"] } },
      data: { status: "CANCELADO", cancelReason: reason, closedAt: new Date() },
    });
    if (count === 0) throw new LayawayError("Ese apartado ya se entregó o se canceló.");
    const credit = order.voucher?.balance.toNumber() ?? 0;
    await recordAudit(
      {
        action: "apartados.cancelar",
        actorId: input.employeeId,
        summary: `Canceló el apartado ${order.folio}: ${reason}. Saldo a favor $${credit.toFixed(2)}`,
        entityType: "OnlineOrder",
        entityId: order.id,
        details: { motivo: reason, saldo: credit, vale: order.voucher?.code ?? null },
      },
      tx
    );
    return { folio: order.folio, voucherCode: credit > 0 ? order.voucher!.code : null, credit };
  });
}

export type LayawayView = {
  id: string;
  folio: string;
  status: "ACTIVO" | "ENTREGADO" | "CANCELADO";
  customer: { id: string | null; name: string; phone: string };
  createdAt: Date;
  dueAt: Date | null;
  daysLeft: number | null;
  total: number;
  paid: number;
  remaining: number;
  voucherCode: string | null;
  credit: number;
  cancelReason: string | null;
  createdBy: string | null;
  items: { productVariantId: string; label: string; quantity: number; unitPrice: number }[];
  payments: { id: string; method: PaymentMethod; amount: number; note: string | null; createdAt: Date; employee: string }[];
};

const LAYAWAY_INCLUDE = {
  items: true,
  voucher: true,
  createdBy: { select: { name: true } },
  layawayPayments: { orderBy: { createdAt: "asc" }, include: { employee: { select: { name: true } } } },
} satisfies Prisma.OnlineOrderInclude;

type LayawayRow = Prisma.OnlineOrderGetPayload<{ include: typeof LAYAWAY_INCLUDE }>;

function toView(o: LayawayRow, now: Date): LayawayView {
  const paid = o.layawayPayments.reduce((s, p) => s + p.amount.toNumber(), 0);
  const total = o.subtotal.toNumber();
  const open = o.status === "NUEVO" || o.status === "LISTO";
  return {
    id: o.id,
    folio: o.folio,
    status: open ? "ACTIVO" : o.status === "ENTREGADO" ? "ENTREGADO" : "CANCELADO",
    customer: { id: o.customerId, name: o.name, phone: o.phone },
    createdAt: o.createdAt,
    dueAt: o.dueAt,
    daysLeft: open && o.dueAt ? daysLeft(o.dueAt, now) : null,
    total,
    paid: Math.round(paid * 100) / 100,
    remaining: remainingBalance(total, paid),
    voucherCode: o.voucher?.code ?? null,
    credit: o.status === "CANCELADO" ? (o.voucher?.balance.toNumber() ?? 0) : 0,
    cancelReason: o.cancelReason,
    createdBy: o.createdBy?.name ?? null,
    items: o.items.map((i) => ({
      productVariantId: i.productVariantId,
      label: variantLabel(i.productName, i.variantName),
      quantity: i.quantity,
      unitPrice: i.unitPrice.toNumber(),
    })),
    payments: o.layawayPayments.map((p) => ({
      id: p.id,
      method: p.method,
      amount: p.amount.toNumber(),
      note: p.note,
      createdAt: p.createdAt,
      employee: p.employee.name,
    })),
  };
}

export async function getLayaway(id: string) {
  const row = await prisma.onlineOrder.findUnique({ where: { id }, include: LAYAWAY_INCLUDE });
  return row?.kind === "APARTADO" ? toView(row, new Date()) : null;
}

// Activos primero los que vencen antes; cerrados, los 50 más recientes.
export async function listLayaways(status: "activos" | "cerrados") {
  const now = new Date();
  const rows = await prisma.onlineOrder.findMany({
    where:
      status === "activos"
        ? { kind: "APARTADO", status: { in: ["NUEVO", "LISTO"] } }
        : { kind: "APARTADO", status: { in: ["ENTREGADO", "CANCELADO"] } },
    include: LAYAWAY_INCLUDE,
    orderBy: status === "activos" ? [{ dueAt: "asc" }, { createdAt: "asc" }] : { closedAt: "desc" },
    take: status === "activos" ? 300 : 50,
  });
  return rows.map((r) => toView(r, now));
}

export async function countOverdueLayaways() {
  return prisma.onlineOrder.count({ where: { kind: "APARTADO", status: { in: ["NUEVO", "LISTO"] }, dueAt: { lt: new Date() } } });
}
