import type { BusinessUnit } from "@prisma/client";
import { BUSINESS_UNITS, isProgramVisible, isUnitVisible } from "./public-business";
import { prisma } from "./prisma";
import { getLoyaltySummary, type LoyaltyProgramSummary } from "./loyalty-points";
import { couponCard, COUPON_LABEL_INCLUDE, type CouponCard } from "./coupon-label";
import { getWalletSummary } from "./loyalty-wallet";
import { BUSINESS_UNIT_LABELS } from "./business-unit";

export type PublicLoyaltyCard = {
  customerName: string;
  code: string;
  programs: LoyaltyProgramSummary[];
  // storeUsable: sirve en la tienda en línea, que solo vende Pet Shop (mismo
  // criterio que listStoreCoupons, lib/online-store.ts).
  coupons: ({ code: string; storeUsable: boolean } & CouponCard)[];
  // Saldo para usar como descuento (1 punto = pointValue pesos), por negocio
  // visible. Aparte de los puntos de progreso de nivel (programs).
  wallet: {
    unit: BusinessUnit;
    label: string;
    points: number;
    value: number;
    // Los que vencen primero (lib/loyalty-expiry.ts); null = no vencen.
    expiresNext: { points: number; date: string } | null;
  }[];
  // Registro en línea sin confirmar en caja: su cupón de bienvenida espera
  // (inactivo) a que caja confirme su teléfono. Ver lib/public-signup.ts.
  pendingWelcome: CouponCard | null;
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

  const [programs, coupons, pendingWelcome, wallet] = await Promise.all([
    getLoyaltySummary(prisma, card.customerId),
    prisma.discountCode.findMany({
      where: {
        customerId: card.customerId,
        isActive: true,
        OR: [{ usedAt: null }, { isReusable: true }],
        AND: [{ OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] }],
      },
      include: {
        ...COUPON_LABEL_INCLUDE,
        productVariant: {
          select: {
            ...COUPON_LABEL_INCLUDE.productVariant.select,
            product: { select: { name: true, category: { select: { businessUnit: true } } } },
          },
        },
      },
      orderBy: { id: "asc" },
    }),
    // Cupón de bienvenida que espera que caja confirme su teléfono.
    prisma.discountCode.findFirst({
      where: { customerId: card.customerId, awaitsFirstSale: true, isActive: false, usedAt: null },
    }),
    getWalletSummary(prisma, card.customerId),
  ]);

  return {
    customerName: card.customer.name,
    code: card.code!,
    programs: programs.filter((p) => isProgramVisible(p.program, visibleUnits)),
    coupons: coupons
      .filter((c) => isUnitVisible(c.businessUnit, visibleUnits))
      .map((c) => ({
        code: c.code,
        storeUsable:
          c.businessUnit !== "CAFE" && (c.productVariant === null || c.productVariant.product.category.businessUnit === "PET_SHOP"),
        ...couponCard(c),
      })),
    wallet: wallet.units
      .filter((u) => isUnitVisible(u.unit, visibleUnits))
      .map((u) => ({
        unit: u.unit,
        label: BUSINESS_UNIT_LABELS[u.unit],
        points: Math.max(0, u.points),
        value: Math.max(0, u.value),
        expiresNext: u.expiresNext,
      })),
    pendingWelcome: pendingWelcome ? couponCard({ ...pendingWelcome, productVariant: null }) : null,
  };
}
