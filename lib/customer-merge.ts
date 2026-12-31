import "server-only";
import type { Prisma } from "@prisma/client";
import { lockCustomer, syncPermanentDiscounts } from "./loyalty-points";
import { expireCustomerPoints } from "./loyalty-expiry";
import { mergeTags } from "./customer-cleanup-shared";

type Tx = Prisma.TransactionClient;

export type MergeSummary = {
  sales: number;
  pets: number;
  points: number;
  stamps: number;
  coupons: number;
  filled: string[];
};

const FILLABLE = ["address", "birthDate", "gender", "whatsappOptInAt", "privacyAcceptedAt", "webConfirmedAt"] as const;
const FIELD_LABELS: Record<string, string> = {
  phone: "teléfono",
  email: "email",
  address: "domicilio",
  birthDate: "cumpleaños",
  gender: "género",
  whatsappOptInAt: "permiso de WhatsApp",
  privacyAcceptedAt: "aviso de privacidad",
  webConfirmedAt: "confirmación del registro en línea",
  passwordHash: "cuenta de la tienda",
};

// Fusiona `dropId` (el repetido) en `keepId` (el que se queda). Todo su
// historial pasa al que se queda; el repetido queda marcado (mergedIntoId),
// sin teléfono ni email, y fuera de listas y búsquedas. Lo que no se puede
// juntar (un descuento permanente por programa, una tarjeta física por
// cliente) se queda en el repetido, inactivo.
export async function mergeCustomers(tx: Tx, keepId: string, dropId: string): Promise<MergeSummary> {
  if (keepId === dropId) throw new Error("Elige dos clientes distintos.");
  for (const id of [keepId, dropId].sort()) await lockCustomer(tx, id);
  const [keep, drop] = await Promise.all([
    tx.customer.findUnique({ where: { id: keepId }, include: { loyaltyCard: true } }),
    tx.customer.findUnique({ where: { id: dropId }, include: { loyaltyCard: true } }),
  ]);
  if (!keep || !drop) throw new Error("Uno de los clientes ya no existe.");
  if (keep.mergedIntoId || drop.mergedIntoId) throw new Error("Uno de los clientes ya se fusionó con otro. Recarga la página.");

  // Lo vencido sale antes: juntos, el saldo nuevo de uno lo revivía.
  for (const id of [keepId, dropId]) await expireCustomerPoints(tx, id);

  // 1. Datos de contacto: se completan los que le falten al que se queda.
  const filled: string[] = [];
  const data: Prisma.CustomerUpdateInput = { tags: mergeTags(keep.tags, drop.tags) };
  for (const field of FILLABLE) {
    if (keep[field] === null && drop[field] !== null) {
      (data as Record<string, unknown>)[field] = drop[field];
      filled.push(FIELD_LABELS[field]);
    }
  }
  if (keep.birthDate === null && drop.birthDate !== null) data.birthDateSetAt = drop.birthDateSetAt;
  const takePhone = !keep.phone && drop.phone ? drop.phone : null;
  const takeEmail = !keep.email && drop.email ? drop.email : null;
  const takePassword = !keep.passwordHash && drop.passwordHash;
  if (takePhone) filled.push(FIELD_LABELS.phone);
  if (takeEmail) filled.push(FIELD_LABELS.email);
  if (takePassword) {
    data.passwordHash = drop.passwordHash;
    data.passwordSetAt = drop.passwordSetAt;
    filled.push(FIELD_LABELS.passwordHash);
  }
  // El repetido suelta teléfono y email (son únicos) antes de pasarlos.
  await tx.customer.update({
    where: { id: dropId },
    data: {
      phone: null,
      email: null,
      passwordHash: null,
      passwordSetAt: null,
      sessionVersion: { increment: 1 },
      tags: [],
      mergedIntoId: keepId,
      mergedAt: new Date(),
    },
  });
  await tx.customer.update({
    where: { id: keepId },
    data: { ...data, ...(takePhone ? { phone: takePhone } : {}), ...(takeEmail ? { email: takeEmail } : {}) },
  });
  // Los que antes se fusionaron en el repetido ahora apuntan al que se queda.
  await tx.customer.updateMany({ where: { mergedIntoId: dropId }, data: { mergedIntoId: keepId } });

  // 2. Historial que se mueve completo.
  const move = { where: { customerId: dropId }, data: { customerId: keepId } };
  const sales = (await tx.sale.updateMany(move)).count;
  await tx.onlineOrder.updateMany(move);
  await tx.voucher.updateMany(move);
  await tx.feedback.updateMany(move);
  await tx.savedCart.updateMany(move);
  await tx.stockAlert.updateMany(move);
  await tx.whatsAppMessage.updateMany(move);
  await tx.customerReminder.updateMany(move);
  const pets = (await tx.pet.updateMany(move)).count;
  await tx.loyaltyPointsEntry.updateMany(move);
  // Incluye los puntos apartados en pedidos en línea sin cobrar.
  await tx.loyaltyWalletEntry.updateMany(move);
  await tx.customerPasswordLink.deleteMany({ where: { customerId: dropId } });

  // Favoritos: llave (cliente, producto); solo los que no tenga ya.
  const favorites = await tx.customerFavorite.findMany({ where: { customerId: dropId } });
  if (favorites.length > 0) {
    await tx.customerFavorite.createMany({
      data: favorites.map((f) => ({ ...f, customerId: keepId })),
      skipDuplicates: true,
    });
    await tx.customerFavorite.deleteMany({ where: { customerId: dropId } });
  }

  // 3. Cupones personales (bienvenida, recompensas, cumpleaños) pasan; el
  // descuento permanente de nivel se recalcula para el que se queda.
  const coupons = (await tx.discountCode.updateMany({ where: { customerId: dropId, loyaltyProgram: null }, data: { customerId: keepId } })).count;
  await tx.discountCode.updateMany({ where: { customerId: dropId, loyaltyProgram: { not: null } }, data: { isActive: false } });

  // Premios de nivel y de cumpleaños ya entregados: pasan si no chocan con
  // uno igual del que se queda (así no se entrega dos veces el mismo).
  for (const grant of await tx.loyaltyTierGrant.findMany({ where: { customerId: dropId } })) {
    // Sin nivel (se borró el nivel): no choca con nada.
    const clash = grant.tierId
      ? await tx.loyaltyTierGrant.findUnique({
          where: { customerId_tierId_cycle: { customerId: keepId, tierId: grant.tierId, cycle: grant.cycle } },
        })
      : null;
    if (!clash) await tx.loyaltyTierGrant.update({ where: { id: grant.id }, data: { customerId: keepId } });
  }
  for (const grant of await tx.birthdayGrant.findMany({ where: { customerId: dropId } })) {
    if (grant.subjectKey === `CLIENTE:${dropId}`) {
      const subjectKey = `CLIENTE:${keepId}`;
      const clash = await tx.birthdayGrant.findUnique({ where: { subjectKey_year: { subjectKey, year: grant.year } } });
      if (!clash) await tx.birthdayGrant.update({ where: { id: grant.id }, data: { customerId: keepId, subjectKey } });
    } else {
      await tx.birthdayGrant.update({ where: { id: grant.id }, data: { customerId: keepId } });
    }
  }

  // 4. Puntos: se suman por programa, los de nivel y el saldo para usar.
  let points = 0;
  for (const balance of await tx.loyaltyBalance.findMany({ where: { customerId: dropId } })) {
    points += balance.points;
    await tx.loyaltyBalance.upsert({
      where: { customerId_program: { customerId: keepId, program: balance.program } },
      create: {
        customerId: keepId,
        program: balance.program,
        points: balance.points,
        lifetimePoints: balance.lifetimePoints,
        cycle: balance.cycle,
        available: balance.available,
      },
      update: {
        points: { increment: balance.points },
        lifetimePoints: { increment: balance.lifetimePoints },
        available: { increment: balance.available },
      },
    });
    await tx.loyaltyBalance.delete({ where: { id: balance.id } });
  }

  // 5. Tarjeta: si el que se queda no tiene, se queda con la del repetido;
  // si los dos tienen, se suman los sellos y la del repetido deja de servir.
  let stamps = 0;
  if (drop.loyaltyCard) {
    stamps = drop.loyaltyCard.stamps;
    if (!keep.loyaltyCard) {
      await tx.loyaltyCard.update({ where: { id: drop.loyaltyCard.id }, data: { customerId: keepId } });
    } else if (stamps > 0) {
      await tx.loyaltyCard.update({ where: { id: keep.loyaltyCard.id }, data: { stamps: { increment: stamps } } });
      await tx.loyaltyCard.update({ where: { id: drop.loyaltyCard.id }, data: { stamps: 0 } });
    }
  }

  await syncPermanentDiscounts(tx, keepId);
  return { sales, pets, points, stamps, coupons, filled };
}
