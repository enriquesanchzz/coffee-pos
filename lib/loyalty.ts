import type { BusinessUnit } from "@prisma/client";
import { BUSINESS_UNITS, isProgramVisible, isUnitVisible } from "./public-business";
import { prisma } from "./prisma";
import { getLoyaltySummary, type LoyaltyProgramSummary } from "./loyalty-points";
import { couponLabel, COUPON_LABEL_INCLUDE } from "./coupon-label";
import { WELCOME_COUPON_PREFIX } from "./welcome-coupon";

export type PublicLoyaltyCard = {
  customerName: string;
  code: string;
  programs: LoyaltyProgramSummary[];
  coupons: { code: string; label: string }[];
  // Registro en línea sin confirmar en caja: su cupón de bienvenida espera
  // (inactivo) a la primera visita. Ver lib/public-signup.ts.
  pendingWelcomePercent: number | null;
};

// DTO mínimo para /lealtad/[code] — ruta pública (sin sesión), así que
// solo trae lo que es seguro mostrar a cualquiera que tenga el link:
// nombre, puntos y nivel por programa y los cupones vigentes. Nada de
// teléfono/email/historial de compras (eso vive en getCustomerDetail, de
// uso exclusivo del staff).
// visibleUnits: negocios que ve el cliente (lib/public-business.ts); los
// puntos y cupones de uno oculto no salen.
export async function getPublicLoyaltyCard(
  code: string,
  visibleUnits: readonly BusinessUnit[] = BUSINESS_UNITS
): Promise<PublicLoyaltyCard | null> {
  const found = await prisma.loyaltyCard.findUnique({
    where: { code },
    include: { customer: true },
  });
  if (!found) return null;
  // Tarjeta de un cliente fusionado (Clientes → Limpieza): muestra al que
  // se quedó, que ya tiene sus puntos y cupones.
  const survivor = found.customer.mergedIntoId
    ? await prisma.customer.findUnique({ where: { id: found.customer.mergedIntoId } })
    : null;
  const card = survivor ? { ...found, customerId: survivor.id, customer: survivor } : found;

  const webPending = card.customer.source === "WEB" && !card.customer.webConfirmedAt;
  const [programs, coupons, pendingWelcome] = await Promise.all([
    getLoyaltySummary(prisma, card.customerId),
    prisma.discountCode.findMany({
      where: {
        customerId: card.customerId,
        isActive: true,
        OR: [{ usedAt: null }, { isReusable: true }],
        AND: [{ OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] }],
      },
      include: COUPON_LABEL_INCLUDE,
      orderBy: { id: "asc" },
    }),
    webPending
      ? prisma.discountCode.findFirst({
          where: { customerId: card.customerId, isActive: false, usedAt: null, code: { startsWith: WELCOME_COUPON_PREFIX } },
          select: { value: true },
        })
      : null,
  ]);

  return {
    customerName: card.customer.name,
    code: card.code!,
    programs: programs.filter((p) => isProgramVisible(p.program, visibleUnits)),
    coupons: coupons
      .filter((c) => isUnitVisible(c.businessUnit, visibleUnits))
      .map((c) => ({ code: c.code, label: couponLabel(c) })),
    pendingWelcomePercent: pendingWelcome ? pendingWelcome.value.toNumber() : null,
  };
}
