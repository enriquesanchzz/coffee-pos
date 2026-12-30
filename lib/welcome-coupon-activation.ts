import type { Prisma } from "@prisma/client";
import { DEFAULT_BRANCH_ID } from "./constants";

// Cupón de bienvenida (D2): nace inactivo (awaitsFirstSale) en caja, en el
// registro en línea y con el primer pedido. Se activa al registrar una venta
// completada del cliente, después de calcular los descuentos de esa venta: no
// sirve en la primera compra y sí en la siguiente. Su vigencia corre desde ahí.

type Tx = Prisma.TransactionClient;

// Dentro de la transacción de la venta, con el cliente ya bloqueado
// (lockCustomer). Regresa los cupones que activó, para avisarle.
export async function activateWelcomeCoupon(tx: Tx, saleId: string, customerId: string): Promise<string[]> {
  const pending = await tx.discountCode.findMany({
    where: { customerId, awaitsFirstSale: true, isActive: false, usedAt: null },
    select: { id: true },
  });
  if (pending.length === 0) return [];
  const branch = await tx.branch.findUnique({ where: { id: DEFAULT_BRANCH_ID }, select: { welcomeCouponValidDays: true } });
  const days = branch?.welcomeCouponValidDays ?? null;
  const ids = pending.map((c) => c.id);
  await tx.discountCode.updateMany({
    where: { id: { in: ids } },
    data: {
      isActive: true,
      awaitsFirstSale: false,
      activatedBySaleId: saleId,
      expiresAt: days ? new Date(Date.now() + days * 86_400_000) : null,
    },
  });
  return ids;
}

type ActivatedCode = { id: string; customerId: string | null; activatedBySaleId: string | null };

async function deactivate(tx: Tx, code: ActivatedCode) {
  // Con otra compra completada, el cupón sigue ganado: ahora cuelga de esa.
  const other = code.customerId
    ? await tx.sale.findFirst({
        where: { customerId: code.customerId, status: "COMPLETADA", id: { not: code.activatedBySaleId ?? undefined } },
        orderBy: { createdAt: "asc" },
        select: { id: true },
      })
    : null;
  await tx.discountCode.update({
    where: { id: code.id },
    data: other
      ? { activatedBySaleId: other.id }
      : { isActive: false, awaitsFirstSale: true, activatedBySaleId: null, expiresAt: null },
  });
}

// La venta se anuló (o se corrigió a otro cliente): el cupón que activó vuelve
// a esperar, si no se ha usado. Los que ya estaban activos antes de esta regla
// no tienen activatedBySaleId y no se tocan.
export async function revertWelcomeCoupon(tx: Tx, saleId: string) {
  const codes = await tx.discountCode.findMany({
    where: { activatedBySaleId: saleId, isActive: true, usedAt: null },
    select: { id: true, customerId: true, activatedBySaleId: true },
  });
  for (const code of codes) await deactivate(tx, code);
}

// Un cupón que estaba usado o apartado y se libera: si la venta que lo activó
// ya no cuenta, vuelve a esperar en vez de quedar disponible.
export async function withdrawReleasedWelcomeCoupon(tx: Tx, discountCodeId: string) {
  const code = await tx.discountCode.findUnique({
    where: { id: discountCodeId },
    select: {
      id: true,
      customerId: true,
      isActive: true,
      usedAt: true,
      activatedBySaleId: true,
      activatedBySale: { select: { status: true, customerId: true } },
    },
  });
  if (!code?.activatedBySale || !code.isActive || code.usedAt) return;
  if (code.activatedBySale.status === "COMPLETADA" && code.activatedBySale.customerId === code.customerId) return;
  await deactivate(tx, code);
}
