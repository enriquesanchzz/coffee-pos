import { Prisma, type BusinessUnit, type DiscountType, type PrismaClient } from "@prisma/client";
import { BUSINESS_UNIT_LABELS } from "./business-unit";
import { variantLabel } from "./coupon-label";
import { withdrawReleasedCouponIfUnearned } from "./loyalty-points";
import { withdrawReleasedWelcomeCoupon } from "./welcome-coupon-activation";

// Regla única de los códigos de descuento y cupones: la usan el POS
// (actions/pos.ts) y la tienda en línea (lib/online-store.ts).
//
// - Un código general (sin cliente) lo usa cualquiera; uno personal, solo su
//   cliente y una vez (salvo el reutilizable de un nivel).
// - El alcance puede ser toda la cuenta, un negocio o una pieza de un producto.
// - Una línea que ya trae promoción no recibe otro descuento.
// - El envío nunca se descuenta: ni como línea del POS (isDelivery)
//   ni en la tienda, donde va aparte.

type Db = Prisma.TransactionClient | PrismaClient;

// invalidCode: el código no existe o no es de quien lo escribe (para contar
// intentos de adivinar códigos en la tienda).
export class DiscountError extends Error {
  constructor(
    message: string,
    readonly invalidCode = false
  ) {
    super(message);
    this.name = "DiscountError";
  }
}

export type DiscountLine = {
  productVariantId: string | null;
  businessUnit: BusinessUnit;
  unitPrice: Prisma.Decimal;
  // Precio de lista de la variante, sin extras.
  variantPrice: Prisma.Decimal | null;
  lineTotal: Prisma.Decimal;
  // false: ya trae una promoción.
  discountable: boolean;
  // El envío no recibe cupones (sí cuenta para pagar con puntos, lib/loyalty-wallet.ts).
  isDelivery?: boolean;
};

export type DiscountScope = {
  type: DiscountType;
  value: Prisma.Decimal;
  businessUnit: BusinessUnit | null;
  productVariantId: string | null;
  // Compra mínima sobre lo que el cupón puede descontar (bienvenida) y tope
  // en pesos de un cupón de % (cumpleaños). null = sin mínimo / sin tope.
  minPurchase?: Prisma.Decimal | null;
  maxDiscount?: Prisma.Decimal | null;
};

function money(value: Prisma.Decimal) {
  return `$${value.toNumber().toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// Cómo se le dice a la cuenta en los avisos.
export type DiscountPlace = "caja" | "tienda";
const PLACE_TEXT = {
  caja: { it: "esta cuenta", inIt: "en esta cuenta", toIt: "a la cuenta", ofIt: "de la venta" },
  tienda: { it: "tu carrito", inIt: "en tu carrito", toIt: "a tu carrito", ofIt: "de tu carrito" },
} as const;

// PORCENTAJE -> % del subtotal; MONTO_FIJO -> monto directo; PRECIO_FINAL
// -> el total resultante ES `value` (el descuento es la diferencia).
export function computeDiscount(type: DiscountType, value: Prisma.Decimal, subtotal: Prisma.Decimal): Prisma.Decimal {
  switch (type) {
    case "PORCENTAJE":
      return subtotal.mul(value).div(100);
    case "MONTO_FIJO":
      return value;
    case "PRECIO_FINAL":
      return subtotal.sub(value);
  }
}

// Sobre qué monto aplica: toda la cuenta descontable, solo las líneas de su
// negocio (businessUnit) o una pieza de su producto (productVariantId).
function discountBase(code: DiscountScope, lines: DiscountLine[], place: DiscountPlace, productLabel: string): Prisma.Decimal {
  const text = PLACE_TEXT[place];
  const discountable = lines.filter((l) => l.discountable && !l.isDelivery);
  if (code.productVariantId) {
    const line = discountable.find((l) => l.productVariantId === code.productVariantId);
    if (!line && lines.some((l) => l.productVariantId === code.productVariantId)) {
      throw new DiscountError(`El producto de este cupón ya trae una promoción ${text.inIt}: no se acumulan.`);
    }
    if (!line) throw new DiscountError(`Este cupón es para ${productLabel}: agrégalo ${text.toIt}.`);
    return Prisma.Decimal.min(line.variantPrice ?? line.unitPrice, line.unitPrice);
  }
  const base = discountable
    .filter((l) => !code.businessUnit || l.businessUnit === code.businessUnit)
    .reduce((sum, l) => sum.add(l.lineTotal), new Prisma.Decimal(0));
  if (code.businessUnit && base.lessThanOrEqualTo(0)) {
    throw new DiscountError(`Este cupón es solo para productos de ${BUSINESS_UNIT_LABELS[code.businessUnit]}.`);
  }
  return base;
}

// Cuánto descuenta un código sobre unas líneas. Redondeado a centavos aquí,
// para que vista previa, descuento guardado y total cobrado usen el mismo
// número. Producto gratis: la pieza completa (el cupón se guarda como $0 a
// propósito, ver createOneTimeReward en lib/loyalty-points.ts).
export function discountAmountFor(
  code: DiscountScope,
  lines: DiscountLine[],
  place: DiscountPlace = "caja",
  productLabel = "el producto del cupón"
): Prisma.Decimal {
  const base = discountBase(code, lines, place, productLabel);
  if (code.minPurchase && base.lessThan(code.minPurchase)) {
    throw new DiscountError(
      `Este cupón es para compras desde ${money(code.minPurchase)}; ${PLACE_TEXT[place].it} lleva ${money(base)}.`
    );
  }
  let amount = (code.productVariantId ? base : computeDiscount(code.type, code.value, base)).toDecimalPlaces(2);
  if (code.maxDiscount && amount.greaterThan(code.maxDiscount)) amount = code.maxDiscount.toDecimalPlaces(2);
  if (code.type === "MONTO_FIJO" && !code.productVariantId && amount.greaterThan(base)) {
    throw new DiscountError(`Este cupón de ${money(amount)} es mayor que ${PLACE_TEXT[place].it} (${money(base)}): agrega más productos.`);
  }
  if (amount.lessThan(0) || amount.greaterThan(base)) {
    throw new DiscountError(`El descuento no puede ser mayor al subtotal ${PLACE_TEXT[place].ofIt}.`);
  }
  if (amount.isZero()) {
    throw new DiscountError(`Este código no descuenta nada ${PLACE_TEXT[place].inIt}: sus productos ya traen promoción.`);
  }
  return amount;
}

const CODE_INCLUDE = {
  productVariant: { select: { name: true, temperature: true, product: { select: { name: true } } } },
} satisfies Prisma.DiscountCodeInclude;

// Valida un código (existe, activo, vigente y, si es personal, de este
// cliente y sin usar) y regresa cuánto descuenta. No lo marca usado.
export async function checkDiscountCode(
  db: Db,
  input: { discountCodeId: string; customerId?: string; lines: DiscountLine[]; place?: DiscountPlace }
) {
  const code = await db.discountCode.findUniqueOrThrow({ where: { id: input.discountCodeId }, include: CODE_INCLUDE });
  if (!code.isActive || (code.expiresAt && code.expiresAt < new Date())) {
    throw new DiscountError("Este código de descuento ya no es válido.");
  }
  if (code.customerId) {
    if (code.customerId !== input.customerId) throw new DiscountError("Este cupón es para otro cliente.");
    if (code.usedAt && !code.isReusable) throw new DiscountError("Este cupón ya se usó.");
  }
  const label = code.productVariant ? `${code.productVariant.product.name} (${variantLabel(code.productVariant)})` : undefined;
  return { code, amount: discountAmountFor(code, input.lines, input.place, label) };
}

// Lo mismo y, si es personal de un uso, lo marca usado dentro de la misma
// transacción de la venta o del pedido (si algo falla después, se revierte
// junto con ella). El reutilizable de un nivel se queda disponible.
// Condicional: si dos cajas o dos pedidos usan el mismo a la vez, solo uno gana.
export async function validateAndConsumeDiscountCode(tx: Prisma.TransactionClient, input: Parameters<typeof checkDiscountCode>[1]) {
  const { code, amount } = await checkDiscountCode(tx, input);
  if (code.customerId && !code.isReusable) {
    const claimed = await tx.discountCode.updateMany({
      where: { id: code.id, usedAt: null, isActive: true },
      data: { usedAt: new Date() },
    });
    if (claimed.count === 0) throw new DiscountError("Este cupón ya se usó.");
  }
  return amount;
}

// Pedido en línea cancelado o sin pagar: el cupón que tenía apartado vuelve a
// estar disponible. Va en la misma transacción que cancela el pedido, y solo
// si de verdad se canceló ahí (así no se libera dos veces).
export async function releaseOrderCoupon(tx: Prisma.TransactionClient, orderId: string) {
  const order = await tx.onlineOrder.findUnique({ where: { id: orderId }, select: { discountCodeId: true } });
  if (!order?.discountCodeId) return;
  const { count } = await tx.discountCode.updateMany({
    where: { id: order.discountCodeId, customerId: { not: null }, usedAt: { not: null } },
    data: { usedAt: null },
  });
  if (count === 0) return;
  // Si mientras tanto se anuló la compra que lo ganó, no queda disponible.
  await withdrawReleasedCouponIfUnearned(tx, order.discountCodeId);
  await withdrawReleasedWelcomeCoupon(tx, order.discountCodeId);
}
