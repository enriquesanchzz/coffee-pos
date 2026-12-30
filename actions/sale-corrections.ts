"use server";

import { revalidatePath } from "next/cache";
import { safeAction } from "@/lib/safe-action";
import { prisma } from "@/lib/prisma";
import { recordAudit } from "@/lib/audit";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { assertSessionEmployee } from "@/lib/session";
import { requireAdminRole, requirePermission } from "@/lib/permissions";
import { awardSalePoints, lockCustomer, revertSalePoints } from "@/lib/loyalty-points";
import { notifyWelcomeCoupons } from "@/lib/whatsapp-notify";
import { activateWelcomeCoupon, revertWelcomeCoupon } from "@/lib/welcome-coupon-activation";
import { saleFolio } from "@/lib/folio";
import { searchCustomerOptions } from "@/lib/customers";
import { loadCorrectionContext } from "@/lib/sale-corrections";
import {
  cleanCorrectionReason,
  customerCorrectionBlock,
  paymentCorrectionBlock,
  planPaymentChanges,
  type PaymentChange,
} from "@/lib/sale-corrections-shared";

// Corregir una venta cobrada (lib/sale-corrections-shared.ts): quien puede
// anular ventas, desde Administración.
async function requireCorrector(employeeId: string) {
  await assertSessionEmployee(employeeId);
  await requirePermission(employeeId, DEFAULT_BRANCH_ID, "VENTA_CANCELAR");
  await requireAdminRole(employeeId, DEFAULT_BRANCH_ID);
}

function refresh(saleId: string) {
  revalidatePath(`/ventas/${saleId}`);
  revalidatePath("/ventas");
  revalidatePath("/caja");
  revalidatePath("/reportes");
  revalidatePath("/clientes", "layout");
}

// Mismo orden de bloqueo que cobrar, anular y devolver: venta → cliente.
async function lockSale(tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0], saleId: string) {
  await tx.$queryRaw`SELECT "id" FROM "sales" WHERE "id" = ${saleId} FOR UPDATE`;
}

// Forma de pago equivocada (ej. se marcó efectivo y fue tarjeta). Solo con
// el turno abierto: el corte se calcula al cerrar con estas formas de pago.
export const correctSalePayments = safeAction(async function correctSalePayments(input: {
  employeeId: string;
  saleId: string;
  changes: PaymentChange[];
  reason: string;
}) {
  await requireCorrector(input.employeeId);
  const reason = cleanCorrectionReason(input.reason);
  await prisma.$transaction(async (tx) => {
    await lockSale(tx, input.saleId);
    const loaded = await loadCorrectionContext(tx, input.saleId);
    if (!loaded || loaded.sale.branchId !== DEFAULT_BRANCH_ID) throw new Error("La venta no existe.");
    const block = paymentCorrectionBlock(loaded.ctx);
    if (block) throw new Error(block);
    const { plan, summary } = planPaymentChanges(
      loaded.sale.payments.map((p) => ({ id: p.id, method: p.method, amount: p.amount.toNumber(), verified: p.verifiedAt !== null })),
      Array.isArray(input.changes) ? input.changes : []
    );
    for (const c of plan) {
      await tx.salePayment.update({
        where: { id: c.payment.id },
        // La referencia de transferencia ya no aplica si deja de serlo.
        data: { method: c.method, ...(c.method !== "TRANSFERENCIA" ? { note: null } : {}) },
      });
    }
    const before = plan.map((c) => ({ pago: c.payment.id, monto: c.payment.amount, metodo: c.payment.method }));
    const after = plan.map((c) => ({ pago: c.payment.id, monto: c.payment.amount, metodo: c.method }));
    await tx.saleCorrection.create({
      data: { saleId: input.saleId, kind: "PAGO", summary, before, after, reason, employeeId: input.employeeId },
    });
    await recordAudit(
      {
        action: "ventas.correccion",
        actorId: input.employeeId,
        entityType: "Sale",
        entityId: input.saleId,
        summary: `Venta ${saleFolio(input.saleId)}: ${summary}. Motivo: ${reason}`,
        details: { antes: before, despues: after, motivo: reason },
      },
      tx
    );
  });
  refresh(input.saleId);
});

// Cliente equivocado (o faltó ponerlo, o sobra): los puntos de la venta se
// le quitan al anterior y se le dan al nuevo, con sus niveles y premios.
export const correctSaleCustomer = safeAction(async function correctSaleCustomer(input: {
  employeeId: string;
  saleId: string;
  customerId: string | null;
  reason: string;
}) {
  await requireCorrector(input.employeeId);
  const reason = cleanCorrectionReason(input.reason);
  const newId = typeof input.customerId === "string" && input.customerId ? input.customerId : null;
  let welcomeCoupons: string[] = [];
  await prisma.$transaction(async (tx) => {
    await lockSale(tx, input.saleId);
    const loaded = await loadCorrectionContext(tx, input.saleId);
    if (!loaded || loaded.sale.branchId !== DEFAULT_BRANCH_ID) throw new Error("La venta no existe.");
    const block = customerCorrectionBlock(loaded.ctx);
    if (block) throw new Error(block);
    const old = loaded.sale.customer;
    if ((old?.id ?? null) === newId) throw new Error("La venta ya tiene ese cliente.");
    const next = newId ? await tx.customer.findUnique({ where: { id: newId }, select: { id: true, name: true, phone: true } }) : null;
    if (newId && !next) throw new Error("Ese cliente ya no existe.");

    // Bloqueo de clientes en orden fijo (evita bloqueos cruzados).
    for (const id of [old?.id, next?.id].filter((v): v is string => !!v).sort()) await lockCustomer(tx, id);
    if (next) {
      const had = await tx.loyaltyPointsEntry.findFirst({
        where: { saleId: input.saleId, customerId: next.id, reason: { in: ["VENTA", "CONVERSION"] } },
      });
      if (had) throw new Error(`Esta venta ya fue de ${next.name} y sus puntos se le quitaron; no se puede regresar a ese cliente.`);
    }
    if (old) await revertSalePoints(tx, input.saleId, old.id);
    await tx.sale.update({ where: { id: input.saleId }, data: { customerId: next?.id ?? null } });
    // Cupón de bienvenida: el que activó esta venta vuelve a esperar y se
    // activa el del cliente correcto.
    await revertWelcomeCoupon(tx, input.saleId);
    if (next) {
      await awardSalePoints(tx, input.saleId, next.id);
      welcomeCoupons = await activateWelcomeCoupon(tx, input.saleId, next.id);
    }

    const label = (c: { name: string } | null) => c?.name ?? "Sin cliente";
    const summary = `Cliente: ${label(old)} → ${label(next)}`;
    const before = { cliente: old ? { id: old.id, nombre: old.name } : null };
    const after = { cliente: next ? { id: next.id, nombre: next.name } : null };
    await tx.saleCorrection.create({
      data: { saleId: input.saleId, kind: "CLIENTE", summary, before, after, reason, employeeId: input.employeeId },
    });
    await recordAudit(
      {
        action: "ventas.correccion",
        actorId: input.employeeId,
        entityType: "Sale",
        entityId: input.saleId,
        summary: `Venta ${saleFolio(input.saleId)}: ${summary}. Motivo: ${reason}`,
        details: { antes: before, despues: after, motivo: reason },
      },
      tx
    );
  });
  notifyWelcomeCoupons(welcomeCoupons);
  refresh(input.saleId);
});

// Buscar el cliente correcto (mismo buscador que el POS).
export const searchCustomersForCorrection = safeAction(async function searchCustomersForCorrection(input: {
  employeeId: string;
  query: string;
}) {
  await requireCorrector(input.employeeId);
  return (await searchCustomerOptions(String(input.query ?? "").slice(0, 80))).map((c) => ({ id: c.id, name: c.name, phone: c.phone }));
});
