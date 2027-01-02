import { prisma } from "./prisma";
import { couponCard, couponLabel, COUPON_LABEL_INCLUDE } from "./coupon-label";
import type { DiscountCodeCategory } from "@prisma/client";

// Estado real del código (QA-008): antes solo se veía isActive, y un cupón
// ya usado o un código vencido aparecían como "activo".
export type DiscountCodeStatus = "ACTIVO" | "USADO" | "VENCIDO" | "INACTIVO";

export type DiscountCodeListItem = {
  id: string;
  code: string;
  type: string;
  value: number;
  isActive: boolean;
  status: DiscountCodeStatus;
  expiresAt: string | null;
  category: DiscountCodeCategory | null;
  // Cupón personal (ej. bienvenida): a quién pertenece.
  customerId: string | null;
  customerName: string | null;
  // "10%", "$20", "Gratis", y de qué es: "Regalo de cumpleaños de Coco, en
  // compras desde $400" (null si no hay más que decir).
  amount: string;
  detail: string | null;
  // Recompensas de lealtad: su alcance ("10% en Cafetería") y que no se
  // edita como un código normal (ver updateDiscountCode).
  loyaltyLabel: string | null;
  lock: "NIVEL" | "RECOMPENSA" | null;
};

function codeCard(code: Parameters<typeof couponCard>[0]) {
  const { amount, detail } = couponCard(code);
  return { amount, detail: detail === "De descuento" ? null : detail };
}

export async function getDiscountCodes(): Promise<DiscountCodeListItem[]> {
  const codes = await prisma.discountCode.findMany({
    orderBy: { code: "asc" },
    include: { customer: true, ...COUPON_LABEL_INCLUDE },
  });
  const now = new Date();
  return codes.map((discountCode) => ({
    ...codeCard(discountCode),
    id: discountCode.id,
    code: discountCode.code,
    type: discountCode.type,
    value: discountCode.value.toNumber(),
    isActive: discountCode.isActive,
    status: !discountCode.isActive
      ? "INACTIVO"
      : discountCode.customerId && discountCode.usedAt && !discountCode.isReusable
        ? "USADO"
        : discountCode.expiresAt && discountCode.expiresAt < now
          ? "VENCIDO"
          : "ACTIVO",
    expiresAt: discountCode.expiresAt?.toISOString() ?? null,
    category: discountCode.category,
    customerId: discountCode.customerId,
    customerName: discountCode.customer?.name ?? null,
    loyaltyLabel: discountCode.businessUnit || discountCode.productVariantId || discountCode.loyaltyProgram ? couponLabel(discountCode) : null,
    lock: discountCode.loyaltyProgram ? "NIVEL" : discountCode.businessUnit || discountCode.productVariantId ? "RECOMPENSA" : null,
  }));
}
