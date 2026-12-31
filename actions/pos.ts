"use server";

import { kitComponentsByVariant } from "@/lib/kit-pieces";
import { openCashDrawerAfterCash } from "@/lib/cash-drawer";
import { safeAction } from "@/lib/safe-action";
import { revalidatePath } from "next/cache";
import {
  Prisma,
  PaymentMethod,
  UnitOfMeasure,
  DiscountType,
  ManualDiscountReason,
  SaleOrderType,
  DomicilioOrigen,
  type BusinessUnit,
  type VariantTemperature,
} from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { DEFAULT_BRANCH_ID, DEFAULT_STOCK_LOCATION_ID, DELIVERY_PRODUCT_ID, MAX_LINE_QUANTITY } from "@/lib/constants";
import {
  getSessionEmployeeId,
  findEmployeeByPin,
  assertSessionEmployee,
  assertPosIdentified,
  consumePosIdentification,
  SessionExpiredError,
} from "@/lib/session";
import { hasPermission, requirePermission } from "@/lib/permissions";
import { getBusinessSettings } from "@/lib/settings";
import { includedTax, PAYMENT_METHOD_LABELS } from "@/lib/settings-shared";
import { zonedClock } from "@/lib/time";
import { unitLabel } from "@/lib/utils";
import { describePieceShortage, SHORTAGE_ERROR_PREFIX } from "@/lib/stock";
import { assertOnlinePaymentApplied } from "@/lib/online-payments";
import { acceptedOrderDiscount, buildOrderPriceCaps, takeOrderPrice } from "@/lib/online-order-price";
import { deliveryVariantIdFor, reservedPiecesByVariant } from "@/lib/online-store";
import { DEFAULT_PRICE_ROUNDING_STEP, roundPrice } from "@/lib/price-rounding";
import { extraComputedPrice } from "@/lib/catalog";
import { AUTHORIZATION_REQUIRED_PREFIX, TAB_FREE_CORRECTION_MINUTES } from "@/lib/tab-corrections";
import { checkDiscountCode, computeDiscount, releaseOrderCoupon, validateAndConsumeDiscountCode, type DiscountLine } from "@/lib/discount-rules";
import { orderPointsFor, settleOrderPoints } from "@/lib/online-order-points";
import { couponLabel, COUPON_LABEL_INCLUDE } from "@/lib/coupon-label";
import { CUSTOMER_OPTION_INCLUDE, toCustomerOption, type CustomerOption } from "@/lib/customers";
import { assertVoucherUsable, issueVoucher, normalizeVoucherCode, redeemVoucherPayments, restoreVoucherPayments } from "@/lib/vouchers";
import { findSaleIdByFolio, getSaleForReturn, type SaleForReturn } from "@/lib/returns";
import { computeReturnRefund } from "@/lib/return-math";
import { saleFolio } from "@/lib/folio";
import { recordAudit } from "@/lib/audit";
import { awardSalePoints, getSaleLoyaltySummary, lockCustomer, revertSalePoints, withdrawReleasedCouponIfUnearned, type SaleLoyaltySummary } from "@/lib/loyalty-points";
import { expireCustomerPoints } from "@/lib/loyalty-expiry";
import { deductReturnWallet, getWalletSummary, quoteForCustomer, recordRedemption, redemptionForSale, type WalletSummary } from "@/lib/loyalty-wallet";
import type { RedeemQuote } from "@/lib/loyalty-redeem-shared";
import { WHOLESALE_PROMOTION_NAME, wholesaleUnitPrice } from "@/lib/wholesale-shared";
import { currentPrice, promoFields } from "@/lib/promo-price-shared";
import { hasCafeLines, TIP_NEEDS_CAFE, type TipDiscount, type TipLine } from "@/lib/tips";

export type CreateSaleExtraIngredientInput = {
  ingredientId: string;
  /** En la unidad que el cliente capturó (baseUnit o Ingredient.standardDoseUnit) — ver `unit`. */
  quantity: number;
  unit: UnitOfMeasure;
};

export type CreateSaleItemInput = {
  productVariantId: string;
  quantity: number;
  modifierOptionIds: string[];
  extraIngredients?: CreateSaleExtraIngredientInput[];
  notes?: string;
};

export type ManualDiscountInput = {
  type: DiscountType;
  value: number;
  reason: ManualDiscountReason;
  authorizingPin: string;
};

export type CreateSaleInput = {
  // Id del intento de cobro (ver Sale.clientRequestId): un reintento con
  // el mismo id regresa la venta ya registrada en vez de duplicarla.
  clientRequestId?: string;
  // El cajero ya vio la advertencia de insumos insuficientes y decidió
  // vender de todos modos (ver findShortages).
  allowShortage?: boolean;
  branchId: string;
  shiftId: string;
  employeeId: string;
  items: CreateSaleItemInput[];
  payments: PaymentInput[];
  // Propina en pesos — se cobra con los pagos pero no cuenta como venta.
  tipAmount?: number;
  orderType: SaleOrderType;
  // Solo aplica cuando orderType = CONSUMO_LOCAL ("Mesa").
  tableNumber?: string;
  // Solo aplica cuando orderType = DOMICILIO.
  domicilioOrigen?: DomicilioOrigen;
  customerId?: string;
  discountCodeId?: string;
  manualDiscount?: ManualDiscountInput;
  // Pagar parte con el saldo de puntos del cliente (lib/loyalty-wallet.ts):
  // el servidor calcula cuánto con los topes; no se combina con cupón ni
  // descuento manual.
  redeemPoints?: boolean;
  // Pedido de la tienda en línea que se está cobrando (lib/online-store.ts):
  // queda ENTREGADO y ligado a esta venta en la misma transacción.
  onlineOrderId?: string;
};

// Propina: valor libre capturado por el cajero (monto ya calculado en el
// cliente a partir de $ o %). Redondeado a centavos y nunca negativo.
// Solo aplica a cafetería (lib/tips.ts): `lines` son las de toda la cuenta.
function validateTipAmount(tip: number | undefined, lines: DiscountLine[]): Prisma.Decimal {
  if (tip === undefined) return new Prisma.Decimal(0);
  if (!Number.isFinite(tip) || tip < 0) {
    throw new Error("La propina no puede ser negativa.");
  }
  const amount = new Prisma.Decimal(tip).toDecimalPlaces(2);
  if (amount.greaterThan(0) && !hasCafeLines(lines.map(toTipLine))) throw new Error(TIP_NEEDS_CAFE);
  return amount;
}

function toTipLine(line: DiscountLine): TipLine {
  return {
    unit: line.businessUnit,
    amount: line.lineTotal.toNumber(),
    productVariantId: line.productVariantId,
    discountable: line.discountable,
    isDelivery: line.isDelivery,
  };
}

export type PaymentInput = {
  method: PaymentMethod;
  // Incluye tipAmount.
  amount: number;
  note?: string;
  // Propina que dejó quien pagó este renglón (pago dividido: cada quien la
  // suya). Si no se manda, con un solo pago la propina de la venta es suya.
  tipAmount?: number;
  // method = VALE: código del vale de saldo a favor (ver lib/vouchers.ts).
  voucherCode?: string;
};

// Renglones de pago listos para guardar: propina repartida y, los de VALE,
// cobrados del saldo de su vale (lib/vouchers.ts).
async function persistablePayments(
  tx: Prisma.TransactionClient,
  payments: PaymentInput[],
  saleTip: Prisma.Decimal,
  onlineOrderId?: string
) {
  const resolved = resolvePaymentTips(payments, saleTip);
  const voucherIds = await redeemVoucherPayments(tx, resolved, onlineOrderId);
  return resolved.map((p, i) => ({
    method: p.method,
    amount: p.amount,
    tipAmount: p.tipAmount,
    note: p.method === "VALE" ? normalizeVoucherCode(p.voucherCode ?? "") : p.note?.trim() || null,
    voucherId: voucherIds[i],
  }));
}

// Reparte la propina de la venta entre los pagos (ver SalePayment.tipAmount)
// — así el corte puede separar propinas en efectivo vs tarjeta/transferencia.
function resolvePaymentTips(payments: PaymentInput[], saleTip: Prisma.Decimal) {
  const anySpecified = payments.some((p) => p.tipAmount !== undefined);
  if (!anySpecified) {
    if (payments.length > 1 && saleTip.greaterThan(0)) {
      throw new Error("Con pago dividido, indica la propina de cada pago.");
    }
    return payments.map((p) => ({ ...p, tipAmount: payments.length === 1 ? saleTip.toNumber() : 0 }));
  }
  let sum = 0;
  const resolved = payments.map((p) => {
    const tip = p.tipAmount ?? 0;
    if (!Number.isFinite(tip) || tip < 0) throw new Error("La propina no puede ser negativa.");
    if (tip > p.amount + 0.005) throw new Error("La propina de un pago no puede ser mayor a lo que se paga.");
    sum += tip;
    return { ...p, tipAmount: Math.round(tip * 100) / 100 };
  });
  if (Math.abs(sum - saleTip.toNumber()) > 0.01) {
    throw new Error("La suma de las propinas por pago no coincide con la propina de la venta.");
  }
  return resolved;
}

// Líneas de la cuenta vistas por un cupón (la regla está en
// lib/discount-rules.ts). El envío es una línea más, pero ningún cupón lo descuenta.
function resolvedToDiscountLines(items: ResolvedSaleItem[]): DiscountLine[] {
  return items.map((item) => ({
    productVariantId: item.productVariantId,
    businessUnit: item.businessUnit,
    unitPrice: item.unitPrice,
    variantPrice: item.variantPrice,
    lineTotal: item.lineTotal,
    discountable: !item.hasAutomaticPromotion,
    isDelivery: item.productId === DELIVERY_PRODUCT_ID,
  }));
}

// Líneas ya guardadas de una cuenta abierta — mismo criterio de
// "descontable" que computeDiscountableSubtotal.
async function persistedDiscountLines(tx: Prisma.TransactionClient | typeof prisma, saleId: string): Promise<DiscountLine[]> {
  const items = await tx.saleItem.findMany({
    where: { saleId },
    include: { productVariant: { select: { price: true, productId: true, product: { select: { category: { select: { businessUnit: true } } } } } } },
  });
  return items.map((item) => ({
    productVariantId: item.productVariantId,
    businessUnit: item.productVariant?.product.category.businessUnit ?? "CAFE",
    unitPrice: item.unitPrice,
    variantPrice: item.productVariant?.price ?? null,
    lineTotal: item.lineTotal,
    discountable: item.comboId === null && item.lineTotal.equals(item.unitPrice.mul(item.quantity)),
    isDelivery: item.productVariant?.productId === DELIVERY_PRODUCT_ID,
  }));
}

// -----------------------------------------------------------------------
// Resolución de items — decisión de arquitectura ADR-001: el inventario
// NUNCA se descuenta por producto terminado, siempre por ingrediente vía
// la receta activa de cada variante, resuelta recursivamente cuando hay
// ingredientes compuestos (ej. un jarabe casero es a su vez una Recipe
// INGREDIENTE_COMPUESTO).
//
// Extraído de lo que antes era el cuerpo de createSale (rama
// "cambios para la sección productos" / "cuentas abiertas") para
// reusarlo también al abrir una cuenta de Mesa y al agregarle rondas de
// productos — una venta normal, abrir cuenta, y cada ronda de una cuenta
// abierta resuelven items de la misma forma.
//
// Sustitución real: cuando un ModifierOption con isSubstitution=true está
// seleccionado, se omite del consumo cualquier línea de receta cuyo
// ingrediente comparte `category` con el ingrediente del sustituto (ej.
// "Leche de avena" reemplaza cualquier línea de categoría LECHE). Es una
// heurística por categoría, no un vínculo explícito línea-por-línea — el
// schema no lo modela así — pero es correcta mientras cada receta tenga a
// lo más una línea por categoría sustituible (el caso real de hoy).
//
// Extras libres (SaleItemIngredientAdjustment, AGREGAR_EXTRA): el cliente
// manda qué ingrediente/unidad/cantidad, nunca el precio — se calcula
// aquí desde el costo cotizado en Compras (IngredientSupplier.isSelected),
// para que un precio manipulado del lado del cliente nunca llegue a
// cobrarse. La cantidad se convierte a baseUnit vía toBaseUnit() antes de
// costear/descontar — el cliente puede capturarla en una "dosis
// estándar" distinta al baseUnit (ej. "1 pump" de vainilla en vez de
// mililitros, ver Ingredient.standardDoseUnit).
type ResolvedSaleItem = {
  productVariantId: string;
  // Para emparejar Paquetes (Combo) por producto, no por variante exacta
  // — ver applyPromotions.
  productId: string;
  recipeVersionId: string | null;
  quantity: number;
  unitPrice: Prisma.Decimal;
  lineTotal: Prisma.Decimal;
  notes: string | null;
  modifiers: { modifierOptionId: string; priceDelta: Prisma.Decimal }[];
  extraIngredients: {
    ingredientId: string;
    quantity: Prisma.Decimal;
    baseUnit: UnitOfMeasure;
    priceDelta: Prisma.Decimal;
  }[];
  // Promociones automáticas (Paquetes/2x1/Día temático) — ver
  // applyPromotions. comboId se persiste en SaleItem.comboId (campo que
  // ya existía en el schema); hasAutomaticPromotion marca que lineTotal
  // ya refleja un ajuste automático, para excluir la línea del subtotal
  // "descontable" por DiscountCode/ManualDiscount (no se apilan).
  comboId: string | null;
  hasAutomaticPromotion: boolean;
  // Se cobró a precio de mayoreo (SaleItem.isWholesale).
  isWholesale?: boolean;
  // Pieza de un pedido en línea con cupón: su precio ya se aceptó con ese
  // descuento, así que no entra a otra promoción.
  priceAccepted?: boolean;
  // Para cupones con alcance (DiscountCode.businessUnit / productVariantId).
  businessUnit: BusinessUnit;
  variantPrice: Prisma.Decimal;
};

// -----------------------------------------------------------------------
// Promociones automáticas (Paquetes/2x1/Día temático) — módulo
// Promociones. Sin manejo de zona horaria especial (hora del servidor,
// igual que el resto del sistema). Se evalúa una vez por ronda de
// resolveSaleItems — una cuenta abierta (Mesa) con varias rondas NO
// combina líneas de rondas distintas para armar un paquete (cada ronda
// se resuelve por separado, igual que ya pasa con recetas/consumo).
//
// Orden de precedencia, cada línea recibe como máximo UNA promoción:
// Paquetes primero (consumen líneas limpias enteras — sin modificadores
// ni extras — por mayor descuento primero), luego 2x1, luego Día
// temático sobre lo que quede sin tocar.
function isPromotionActiveNow(
  daysOfWeek: number[],
  startTime: string | null,
  endTime: string | null,
  now: Date
): boolean {
  // Día y hora de la sucursal, no del servidor (ver lib/time.ts).
  const clock = zonedClock(now);
  const toMinutes = (t: string) => {
    const [h, m] = t.split(":").map(Number);
    return h * 60 + m;
  };
  const minutesNow = clock.hour * 60 + clock.minute;
  const start = startTime ? toMinutes(startTime) : 0;
  const end = endTime ? toMinutes(endTime) : 23 * 60 + 59;

  // Horario que cruza la medianoche (ej. 18:00 → 02:00, QA-007): activo
  // desde `start` hasta el fin del día y de 00:00 a `end`. La parte de
  // madrugada pertenece al día en que empezó la promoción (viernes 18:00 →
  // sábado 02:00 cuenta como "viernes" para daysOfWeek).
  const crossesMidnight = start > end;
  let weekday = clock.weekday;
  if (crossesMidnight) {
    const inLateWindow = minutesNow >= start;
    const inEarlyWindow = minutesNow <= end;
    if (!inLateWindow && !inEarlyWindow) return false;
    if (inEarlyWindow && !inLateWindow) weekday = (weekday + 6) % 7;
  } else if (minutesNow < start || minutesNow > end) {
    return false;
  }

  return daysOfWeek.length === 0 || daysOfWeek.includes(weekday);
}

// Promoción automática aplicada en una ronda — se regresa al POS para que
// el cajero vea por qué cambió el total (antes el subtotal bajaba o subía
// sin ninguna explicación).
export type AppliedPromotion = { name: string; saving: number };

async function applyPromotions(
  tx: Prisma.TransactionClient,
  saleItemsData: ResolvedSaleItem[],
  now: Date
): Promise<{ discountableSubtotal: Prisma.Decimal; applied: AppliedPromotion[] }> {
  const savings = new Map<string, Prisma.Decimal>();
  function recordSaving(name: string, saving: Prisma.Decimal) {
    if (saving.lessThanOrEqualTo(0)) return;
    savings.set(name, (savings.get(name) ?? new Prisma.Decimal(0)).add(saving));
  }

  // Una línea "modificada" no califica (2x1/día temático), pero un grupo
  // de modificadores como "Tipo de leche" con su opción base seleccionada
  // (ej. "Entera", priceDelta=0, sin sustituir ingrediente) no cuenta
  // como modificación real — es solo la receta por default, no algo que
  // el cliente cambió. Sin este matiz, ninguna bebida con leche (Latte,
  // Cortado, etc.) podría calificar nunca, ni siquiera sin pedir ningún
  // cambio — y el pedido original del usuario usa justo "Jueves de Latte
  // al 50%" como ejemplo de Día temático.
  function isEligible(item: ResolvedSaleItem) {
    const hasRealModifier = item.modifiers.some((m) => !m.priceDelta.equals(0));
    return !hasRealModifier && item.extraIngredients.length === 0 && !item.hasAutomaticPromotion && !item.priceAccepted;
  }

  // Un ingrediente extra sí puede ir dentro de un paquete (a diferencia
  // de 2x1/día temático) — se cobra aparte, encima del precio del
  // paquete, en vez de descalificar la línea.
  function extrasAmount(item: ResolvedSaleItem) {
    const perUnit = item.extraIngredients.reduce((sum, e) => sum.add(e.priceDelta), new Prisma.Decimal(0));
    return perUnit.mul(item.quantity);
  }
  function comboEligible(item: ResolvedSaleItem) {
    const hasRealModifier = item.modifiers.some((m) => !m.priceDelta.equals(0));
    return !hasRealModifier && !item.hasAutomaticPromotion && !item.priceAccepted;
  }

  // --- Paquetes (Combo) — match por PRODUCTO+cantidad (cualquier
  // variante activa cuenta, ver ComboItem en el schema), nunca se parte
  // una línea.
  const combos = await tx.combo.findMany({
    where: { isActive: true },
    include: { items: { include: { product: { include: { variants: { where: { isActive: true } } } } } } },
  });
  function comboDiscount(combo: (typeof combos)[number]) {
    // Referencia conservadora: la variante más barata de cada producto
    // (igual que assertComboIsCheaper en actions/promotions.ts) — la
    // variante real la decide el cajero al vender.
    const normalTotal = combo.items.reduce((sum, item) => {
      const prices = item.product.variants.map((v) => v.price);
      const minPrice = prices.length > 0 ? Prisma.Decimal.min(...prices) : new Prisma.Decimal(0);
      return sum.add(minPrice.mul(item.quantity));
    }, new Prisma.Decimal(0));
    return normalTotal.sub(combo.price);
  }
  // Un paquete solo se aplica si de verdad abarata: uno guardado con
  // precio >= a sus productos por separado (posible antes de validar al
  // crearlo) cobraba DE MÁS automáticamente sin que el cajero lo notara.
  const activeCombos = combos.filter(
    (c) => isPromotionActiveNow(c.daysOfWeek, c.startTime, c.endTime, now) && comboDiscount(c).greaterThan(0)
  );
  activeCombos.sort((a, b) => comboDiscount(b).sub(comboDiscount(a)).toNumber());

  for (const combo of activeCombos) {
    const matchedIndices: number[] = [];
    let allMatched = true;
    for (const comboItem of combo.items) {
      const matchIndex = saleItemsData.findIndex(
        (item, idx) =>
          comboEligible(item) &&
          !matchedIndices.includes(idx) &&
          item.productId === comboItem.productId &&
          item.quantity === comboItem.quantity
      );
      if (matchIndex === -1) {
        allMatched = false;
        break;
      }
      matchedIndices.push(matchIndex);
    }
    if (!allMatched) continue;

    // Reparto proporcional al precio normal de cada línea (sin contar
    // extras, que se cobran completos aparte), para que la suma sea
    // EXACTAMENTE combo.price — el último renglón absorbe el redondeo,
    // para no perder ni ganar centavos.
    const basePortion = (idx: number) => saleItemsData[idx].lineTotal.sub(extrasAmount(saleItemsData[idx]));
    const originalTotal = matchedIndices.reduce((sum, idx) => sum.add(basePortion(idx)), new Prisma.Decimal(0));
    if (originalTotal.lessThanOrEqualTo(combo.price)) continue;
    recordSaving(combo.name, originalTotal.sub(combo.price));
    let assigned = new Prisma.Decimal(0);
    matchedIndices.forEach((idx, i) => {
      const isLast = i === matchedIndices.length - 1;
      const share = isLast
        ? combo.price.sub(assigned)
        : basePortion(idx).div(originalTotal).mul(combo.price).toDecimalPlaces(2);
      assigned = assigned.add(share);
      saleItemsData[idx].lineTotal = share.add(extrasAmount(saleItemsData[idx]));
      saleItemsData[idx].comboId = combo.id;
      saleItemsData[idx].hasAutomaticPromotion = true;
    });
  }

  // --- 2x1 — de cada 2 unidades de la línea, se cobra 1.
  const claimedByTwoForOne = new Set<ResolvedSaleItem>();
  const dosPorUnoPromotions = await tx.promotion.findMany({
    where: { isActive: true, category: "DOS_POR_UNO" },
    include: { variants: true },
  });
  const activeDosPorUno = dosPorUnoPromotions.filter((p) =>
    isPromotionActiveNow(p.daysOfWeek, p.startTime, p.endTime, now)
  );
  const dosPorUnoByVariantId = new Map<string, (typeof activeDosPorUno)[number]>();
  for (const promo of activeDosPorUno) {
    for (const v of promo.variants) {
      if (!dosPorUnoByVariantId.has(v.productVariantId)) dosPorUnoByVariantId.set(v.productVariantId, promo);
    }
  }

  for (const item of saleItemsData) {
    if (!isEligible(item)) continue;
    const promo = dosPorUnoByVariantId.get(item.productVariantId);
    if (!promo) continue;
    const chargeableQuantity = Math.ceil(item.quantity / 2);
    const newTotal = item.unitPrice.mul(chargeableQuantity);
    // Una sola pieza en 2x1 no ahorra nada: no cuenta como promoción (si
    // no, bloquearía un cupón; y al cerrar una cuenta se re-deriva así).
    // Pero sigue "ocupada" por el 2x1 para Día temático, como antes.
    if (!newTotal.lessThan(item.lineTotal)) {
      claimedByTwoForOne.add(item);
      continue;
    }
    recordSaving(promo.name, item.lineTotal.sub(newTotal));
    item.lineTotal = newTotal;
    item.hasAutomaticPromotion = true;
  }

  // --- Día temático — descuento porcentaje/monto fijo/precio final
  // sobre la línea, vía el mismo computeDiscount que usan los
  // descuentos de venta completa.
  const diaTematicoPromotions = await tx.promotion.findMany({
    where: { isActive: true, category: "DIA_TEMATICO" },
    include: { variants: true },
  });
  const activeDiaTematico = diaTematicoPromotions.filter((p) =>
    isPromotionActiveNow(p.daysOfWeek, p.startTime, p.endTime, now)
  );
  const diaTematicoByVariantId = new Map<string, (typeof activeDiaTematico)[number]>();
  for (const promo of activeDiaTematico) {
    for (const v of promo.variants) {
      if (!diaTematicoByVariantId.has(v.productVariantId)) {
        diaTematicoByVariantId.set(v.productVariantId, promo);
      }
    }
  }

  for (const item of saleItemsData) {
    if (!isEligible(item) || claimedByTwoForOne.has(item)) continue;
    const promo = diaTematicoByVariantId.get(item.productVariantId);
    if (!promo || !promo.discountType || !promo.discountValue) continue;
    const discount = computeDiscount(promo.discountType, promo.discountValue, item.lineTotal);
    const newTotal = Prisma.Decimal.max(0, item.lineTotal.sub(discount));
    if (!newTotal.lessThan(item.lineTotal)) continue;
    recordSaving(promo.name, item.lineTotal.sub(newTotal));
    item.lineTotal = newTotal;
    item.hasAutomaticPromotion = true;
  }

  // Subtotal "descontable" por DiscountCode/ManualDiscount — excluye las
  // líneas que ya recibieron una promoción automática, para que no se
  // apilen dos descuentos sobre la misma línea.
  const discountableSubtotal = saleItemsData
    .filter((item) => !item.hasAutomaticPromotion)
    .reduce((sum, item) => sum.add(item.lineTotal), new Prisma.Decimal(0));
  const applied = [...savings].map(([name, saving]) => ({ name, saving: saving.toNumber() }));
  return { discountableSubtotal, applied };
}

// Opciones de resolveSaleItems (auditoría 21/12/2026):
// - strict: líneas NUEVAS que manda el POS. La variante y su producto deben
//   estar activos y cada modificador debe ser de un grupo de esa variante
//   (antes se aceptaba cualquier id: una variante dada de baja o la opción
//   de otro producto, con otro precio). Las correcciones de cuentas
//   abiertas recalculan líneas ya guardadas sin strict.
// - onlineOrderId: pedido de la tienda que se está cobrando. Sus piezas se
//   cobran al precio del pedido si subió (lib/online-order-price.ts) y sus
//   variantes pasan aunque se hayan desactivado después de pedir.
// - customerId: cliente de la venta; si es mayorista paga precio de
//   mayoreo (lib/wholesale-shared.ts).
type ResolveOptions = { strict?: boolean; onlineOrderId?: string; customerId?: string | null };

async function orderPriceCapsFor(db: Prisma.TransactionClient, onlineOrderId: string | undefined) {
  if (!onlineOrderId) return null;
  const order = await db.onlineOrder.findUnique({
    where: { id: onlineOrderId },
    select: {
      status: true,
      deliveryFee: true,
      discountTotal: true,
      pointsUsed: true,
      deliveryZone: { select: { variantId: true } },
      items: { select: { productVariantId: true, unitPrice: true, quantity: true } },
    },
  });
  if (!order || (order.status !== "NUEVO" && order.status !== "LISTO")) return null;
  // Con cupón o puntos se cobra exacto lo pedido: así el descuento no cambia.
  const exact = order.discountTotal.gt(0) || order.pointsUsed > 0;
  const caps = buildOrderPriceCaps(
    order.items.map((i) => ({ productVariantId: i.productVariantId, unitPrice: i.unitPrice.toNumber(), quantity: i.quantity })),
    exact
  );
  if (order.deliveryFee.gt(0)) caps.set(deliveryVariantIdFor(order), { price: order.deliveryFee.toNumber(), remaining: 1, exact });
  return caps;
}

// Cupón que el cliente usó al pedir en línea: en caja viene aplicado con lo
// que se le descontó entonces, aunque ya haya vencido. No se vuelve a validar
// ni a consumir (quedó apartado al crear el pedido).
async function orderCouponFor(db: Prisma.TransactionClient, onlineOrderId: string | undefined, sold: ResolvedSaleItem[]) {
  if (!onlineOrderId) return null;
  const order = await db.onlineOrder.findUnique({
    where: { id: onlineOrderId },
    select: {
      folio: true,
      status: true,
      discountTotal: true,
      discountCode: { include: COUPON_LABEL_INCLUDE },
      items: {
        select: {
          productVariantId: true,
          unitPrice: true,
          listPrice: true,
          quantity: true,
          productVariant: { select: { product: { select: { category: { select: { businessUnit: true } } } } } },
        },
      },
    },
  });
  if (!order || (order.status !== "NUEVO" && order.status !== "LISTO") || order.discountTotal.lessThanOrEqualTo(0)) return null;
  const code = order.discountCode;
  const amount = acceptedOrderDiscount(
    order.discountTotal.toNumber(),
    order.items.map((i) => ({
      productVariantId: i.productVariantId,
      unitPrice: i.unitPrice.toNumber(),
      quantity: i.quantity,
      eligible:
        i.listPrice === null && (!code?.businessUnit || i.productVariant.product.category.businessUnit === code.businessUnit),
    })),
    sold,
    code?.productVariantId ?? null
  );
  return {
    folio: order.folio,
    codeId: code?.id ?? null,
    customerId: code?.customerId ?? null,
    label: code ? couponLabel(code) : "Descuento",
    scope: code && { businessUnit: code.businessUnit, productVariantId: code.productVariantId },
    amount: new Prisma.Decimal(amount),
  };
}

async function resolveSaleItems(
  tx: Prisma.TransactionClient,
  items: CreateSaleItemInput[],
  options: ResolveOptions = {}
): Promise<{
  saleItemsData: ResolvedSaleItem[];
  consumption: Map<string, Prisma.Decimal>;
  subtotal: Prisma.Decimal;
  discountableSubtotal: Prisma.Decimal;
  appliedPromotions: AppliedPromotion[];
}> {
  const ingredientInfoCache = new Map<string, { baseUnit: UnitOfMeasure; categoryId: string }>();
  const consumption = new Map<string, Prisma.Decimal>();

  async function getIngredientInfo(ingredientId: string) {
    let info = ingredientInfoCache.get(ingredientId);
    if (!info) {
      const ingredient = await tx.ingredient.findUniqueOrThrow({ where: { id: ingredientId } });
      info = { baseUnit: ingredient.baseUnit, categoryId: ingredient.categoryId };
      ingredientInfoCache.set(ingredientId, info);
    }
    return info;
  }

  async function toBaseUnit(ingredientId: string, quantity: Prisma.Decimal, unit: UnitOfMeasure) {
    const { baseUnit } = await getIngredientInfo(ingredientId);
    if (unit === baseUnit) return quantity;

    const conversion = await tx.unitConversion.findUnique({
      where: { fromUnit_toUnit: { fromUnit: unit, toUnit: baseUnit } },
    });
    if (!conversion) {
      throw new Error(
        `Falta registrar la conversión de ${unit} a ${baseUnit} (UnitConversion) para descontar inventario correctamente.`
      );
    }
    return quantity.mul(conversion.factor);
  }

  // Precio al cliente de un extra (solo insumos marcados "Se vende como
  // extra", ver Ingredient.soldAsExtra):
  //   - Ingredient.extraUnitPrice si está definido (por unidad de
  //     standardDoseUnit, o de baseUnit si no tiene dosis estándar);
  //   - si no, costo cotizado ÷ % de food cost objetivo por dosis,
  //     redondeado al paso de Configuración y nunca gratis
  //     (extraComputedPrice, el mismo que la vista previa del POS).
  let pricing: { targetFoodCostPercent: number; roundingStep: number } | null = null;
  async function pricingConfig() {
    if (!pricing) {
      const branch = await tx.branch.findUnique({ where: { id: DEFAULT_BRANCH_ID } });
      pricing = {
        targetFoodCostPercent: branch?.targetFoodCostPercent?.toNumber() ?? 30,
        roundingStep: branch?.priceRoundingStep.toNumber() ?? DEFAULT_PRICE_ROUNDING_STEP,
      };
    }
    return pricing;
  }
  async function extraPriceDelta(ingredientId: string, baseQty: Prisma.Decimal) {
    const ingredient = await tx.ingredient.findUniqueOrThrow({ where: { id: ingredientId } });
    if (!ingredient.soldAsExtra || !ingredient.isActive) {
      throw new Error(`"${ingredient.name}" no se vende como extra.`);
    }
    const pricingUnit = ingredient.standardDoseUnit ?? ingredient.baseUnit;
    const basePerPricingUnit = await toBaseUnit(ingredientId, new Prisma.Decimal(1), pricingUnit);
    let unitPrice: Prisma.Decimal;
    if (ingredient.extraUnitPrice) {
      unitPrice = ingredient.extraUnitPrice;
    } else {
      const supplierCost = await tx.ingredientSupplier.findFirst({
        where: { ingredientId, isSelected: true },
      });
      const { targetFoodCostPercent, roundingStep } = await pricingConfig();
      const costPerDose = basePerPricingUnit.mul(supplierCost?.cost ?? new Prisma.Decimal(0)).toNumber();
      unitPrice = new Prisma.Decimal(extraComputedPrice(costPerDose, targetFoodCostPercent, roundingStep));
    }
    return baseQty.div(basePerPricingUnit).mul(unitPrice).toDecimalPlaces(2);
  }

  function addConsumption(ingredientId: string, quantity: Prisma.Decimal) {
    consumption.set(ingredientId, (consumption.get(ingredientId) ?? new Prisma.Decimal(0)).add(quantity));
  }

  async function resolveRecipeConsumption(
    recipeVersionId: string,
    multiplier: Prisma.Decimal,
    excludedCategories: Set<string>,
    depth = 0
  ) {
    if (depth > 10) {
      throw new Error("Profundidad máxima de receta compuesta excedida — posible ciclo entre recetas.");
    }

    const lines = await tx.recipeIngredient.findMany({ where: { recipeVersionId } });

    for (const line of lines) {
      const lineQuantity = line.quantity.mul(multiplier);

      if (line.ingredientId) {
        const { categoryId } = await getIngredientInfo(line.ingredientId);
        if (excludedCategories.has(categoryId)) continue; // sustituido, no se descuenta el ingrediente base
        const baseQty = await toBaseUnit(line.ingredientId, lineQuantity, line.unit);
        addConsumption(line.ingredientId, baseQty);
      } else if (line.composedRecipeId) {
        const composedVersion = await tx.recipeVersion.findFirst({
          where: { recipeId: line.composedRecipeId, isActive: true },
        });
        if (!composedVersion) {
          throw new Error(
            `El ingrediente compuesto (recipeId=${line.composedRecipeId}) no tiene una versión de receta activa.`
          );
        }
        await resolveRecipeConsumption(composedVersion.id, lineQuantity, excludedCategories, depth + 1);
      }
    }
  }

  // Vasos por tamaño (ver ProductVariant.sizeOz, "Módulo Productos") —
  // se cargan una sola vez; se elige el más chico que alcance para cada
  // variante con sizeOz, en vez de que la receta lo liste como
  // ingrediente manual.
  const cupIngredients = await tx.ingredient.findMany({
    where: { cupCapacityOz: { not: null }, isActive: true },
    orderBy: { cupCapacityOz: "asc" },
  });

  const saleItemsData: ResolvedSaleItem[] = [];
  const orderCaps = await orderPriceCapsFor(tx, options.onlineOrderId);
  const isWholesaleCustomer = options.customerId
    ? ((await tx.customer.findUnique({ where: { id: options.customerId }, select: { isWholesale: true } }))?.isWholesale ?? false)
    : false;
  let wholesaleSaving = new Prisma.Decimal(0);

  for (const item of items) {
    if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
      throw new Error("La cantidad de cada línea debe ser un número entero mayor a cero.");
    }
    if (item.quantity > MAX_LINE_QUANTITY) {
      throw new Error(`Máximo ${MAX_LINE_QUANTITY} piezas por línea.`);
    }

    const variant = await tx.productVariant.findUniqueOrThrow({
      where: { id: item.productVariantId },
      include: { product: { select: { name: true, isActive: true, category: { select: { businessUnit: true } } } } },
    });
    if (options.strict && !orderCaps?.has(variant.id) && (!variant.isActive || !variant.product.isActive)) {
      throw new Error(`${variant.product.name} (${variant.name}) ya no está a la venta. Quítalo de la cuenta.`);
    }

    // Pet Shop de reventa: su propio artículo de inventario, 1 pieza por
    // unidad vendida (lib/pet-stock.ts) — con faltantes y anulación igual
    // que los insumos.
    // Kit (lib/kits-shared.ts): no tiene inventario propio, descuenta cada
    // pieza (cantidad de la pieza × kits). Anular y devolver usan este mismo
    // cálculo, así que regresan las piezas.
    const kitPieces = (await kitComponentsByVariant(tx, [variant.id])).get(variant.id);
    if (kitPieces) {
      for (const piece of kitPieces) {
        if (!piece.stockItemId) throw new Error(`Una pieza del kit ${variant.product.name} no tiene inventario.`);
        addConsumption(piece.stockItemId, new Prisma.Decimal(piece.quantity * item.quantity));
      }
    } else if (variant.stockItemId) {
      addConsumption(variant.stockItemId, new Prisma.Decimal(item.quantity));
    }

    if (variant.sizeOz) {
      const cup = cupIngredients.find((c) => c.cupCapacityOz!.gte(variant.sizeOz!));
      if (!cup) {
        throw new Error(
          `No hay un vaso registrado con capacidad suficiente para ${variant.sizeOz}oz (variante "${variant.name}").`
        );
      }
      addConsumption(cup.id, new Prisma.Decimal(item.quantity));
    }

    const activeRecipe = await tx.recipe.findFirst({
      where: { productVariantId: variant.id, kind: "PRODUCTO_VENDIBLE" },
      include: { versions: { where: { isActive: true }, take: 1 } },
    });
    const recipeVersion = activeRecipe?.versions[0] ?? null;

    const { roundingStep } = await pricingConfig();
    // Leches y extras del grupo: el precio guardado sale de costo ÷ % de
    // food cost; se cobra redondeado, igual que lo muestra el POS.
    const optionIds = [...new Set(item.modifierOptionIds)];
    const foundOptions = optionIds.length
      ? await tx.modifierOption.findMany({
          where: { id: { in: optionIds }, ...(options.strict ? { group: { productVariantId: variant.id } } : {}) },
        })
      : [];
    if (options.strict && foundOptions.length !== optionIds.length) {
      throw new Error(`Una opción elegida no es de ${variant.product.name} (${variant.name}). Vuelve a agregarlo.`);
    }
    const modifierOptions = foundOptions.map((opt) => ({ ...opt, priceDelta: new Prisma.Decimal(roundPrice(opt.priceDelta.toNumber(), roundingStep)) }));

    const modifierTotal = modifierOptions.reduce((sum, opt) => sum.add(opt.priceDelta), new Prisma.Decimal(0));

    // Extras libres: precio SIEMPRE calculado aquí, nunca confiado del
    // cliente (ver extraPriceDelta). Cantidad convertida a baseUnit antes
    // de costear/descontar (ver nota arriba).
    const resolvedExtras: ResolvedSaleItem["extraIngredients"] = [];
    let extrasTotal = new Prisma.Decimal(0);

    for (const extra of item.extraIngredients ?? []) {
      if (extra.quantity <= 0) {
        throw new Error("La cantidad de un ingrediente extra debe ser mayor a cero.");
      }
      const { baseUnit } = await getIngredientInfo(extra.ingredientId);
      const baseQty = await toBaseUnit(extra.ingredientId, new Prisma.Decimal(extra.quantity), extra.unit);
      const priceDelta = await extraPriceDelta(extra.ingredientId, baseQty);
      extrasTotal = extrasTotal.add(priceDelta);
      resolvedExtras.push({ ingredientId: extra.ingredientId, quantity: baseQty, baseUnit, priceDelta });
    }

    // Pedido en línea: el precio con el que se pidió, si el actual es mayor.
    const listPrice = new Prisma.Decimal(
      takeOrderPrice(
        orderCaps,
        variant.id,
        item.quantity,
        // Precio promocional vigente (lib/promo-price-shared.ts).
        currentPrice(promoFields(variant)),
        modifierOptions.length === 0 && resolvedExtras.length === 0
      )
    );
    const unitPrice = listPrice.add(modifierTotal).add(extrasTotal);
    let lineTotal = unitPrice.mul(item.quantity);

    // Mayoreo: como un 2x1, unitPrice se queda con el precio normal y
    // lineTotal baja; la línea ya no entra a otras promociones ni a
    // descuentos. Un pedido de la tienda se cobra a su propio precio.
    const wholesale = orderCaps?.has(variant.id)
      ? null
      : wholesaleUnitPrice({
          listPrice: listPrice.toNumber(),
          wholesalePrice: variant.wholesalePrice?.toNumber() ?? null,
          minQty: variant.wholesaleMinQty,
          quantity: item.quantity,
          isWholesaleCustomer,
        });
    if (wholesale !== null) {
      const wholesaleTotal = new Prisma.Decimal(wholesale).add(modifierTotal).add(extrasTotal).mul(item.quantity);
      wholesaleSaving = wholesaleSaving.add(lineTotal.sub(wholesaleTotal));
      lineTotal = wholesaleTotal;
    }

    saleItemsData.push({
      productVariantId: variant.id,
      productId: variant.productId,
      recipeVersionId: recipeVersion?.id ?? null,
      quantity: item.quantity,
      unitPrice,
      lineTotal,
      notes: item.notes?.trim() || null,
      modifiers: modifierOptions.map((opt) => ({ modifierOptionId: opt.id, priceDelta: opt.priceDelta })),
      extraIngredients: resolvedExtras,
      comboId: null,
      hasAutomaticPromotion: wholesale !== null,
      isWholesale: wholesale !== null,
      priceAccepted: orderCaps?.get(variant.id)?.exact ?? false,
      businessUnit: variant.product.category.businessUnit,
      variantPrice: listPrice,
    });

    const substitutionCategories = new Set<string>();
    for (const opt of modifierOptions) {
      if (opt.isSubstitution && opt.ingredientId) {
        const { categoryId } = await getIngredientInfo(opt.ingredientId);
        substitutionCategories.add(categoryId);
      }
    }

    if (recipeVersion) {
      await resolveRecipeConsumption(recipeVersion.id, new Prisma.Decimal(item.quantity), substitutionCategories);
    }

    for (const opt of modifierOptions) {
      if (opt.ingredientId && opt.quantityDelta && opt.unit) {
        const baseQty = await toBaseUnit(opt.ingredientId, opt.quantityDelta.mul(item.quantity), opt.unit);
        addConsumption(opt.ingredientId, baseQty);
      }
    }

    // Extras libres también consumen inventario, escalados por la
    // cantidad de la línea — igual que los ModifierOption con ingrediente.
    for (const extra of resolvedExtras) {
      addConsumption(extra.ingredientId, extra.quantity.mul(item.quantity));
    }
  }

  const { discountableSubtotal, applied: appliedPromotions } = await applyPromotions(
    tx,
    saleItemsData,
    new Date()
  );
  const subtotal = saleItemsData.reduce((sum, item) => sum.add(item.lineTotal), new Prisma.Decimal(0));
  if (wholesaleSaving.greaterThan(0)) {
    appliedPromotions.unshift({ name: WHOLESALE_PROMOTION_NAME, saving: wholesaleSaving.toNumber() });
  }

  return { saleItemsData, consumption, subtotal, discountableSubtotal, appliedPromotions };
}

// Insumos que no alcanzan para una ronda: consumo (en baseUnit) contra el
// stock actual de la ubicación por defecto. Antes se vendía sin revisar y
// el stock quedaba en negativo sin que nadie lo notara (QA-003). Política
// acordada: advertir y permitir solo si el cajero lo confirma.
// pieces: artículo de Pet Shop (una pieza física, lib/pet-stock.ts). Esos
// nunca se venden de más, aunque haya permiso de vender con faltantes: no
// se puede entregar una pieza que no existe (rediseño UX fase 2).
export type StockShortage = {
  ingredientId: string;
  name: string;
  unit: string;
  missing: number;
  // reserved: piezas apartadas por pedidos de la tienda en línea.
  pieces?: { available: number; productName: string; reserved?: number };
};

async function findShortages(
  tx: Prisma.TransactionClient,
  consumption: Map<string, Prisma.Decimal>,
  // Pedido en línea que se está cobrando: sus piezas apartadas son suyas.
  onlineOrderId?: string
): Promise<StockShortage[]> {
  const ids = [...consumption.keys()];
  if (ids.length === 0) return [];
  const [ingredients, stocks] = await Promise.all([
    tx.ingredient.findMany({
      where: { id: { in: ids } },
      include: { retailVariant: { select: { id: true, name: true, product: { select: { name: true } } } } },
    }),
    tx.inventoryStock.findMany({
      where: { ingredientId: { in: ids }, stockLocationId: DEFAULT_STOCK_LOCATION_ID },
    }),
  ]);
  // Piezas de Pet Shop apartadas por pedidos de la tienda en línea (NUEVO
  // o LISTO): la tienda ya no las ofrece, así que en caja tampoco se
  // venden a alguien más (auditoría 21/12/2026: antes el mostrador podía
  // vender la última pieza de un pedido ya confirmado al cliente).
  const retailVariantIds = ingredients.flatMap((i) => (i.retailVariant ? [i.retailVariant.id] : []));
  const reserved = await reservedPiecesByVariant(tx, retailVariantIds, onlineOrderId);
  const stockById = new Map(stocks.map((s) => [s.ingredientId, s.quantity]));
  const shortages: StockShortage[] = [];
  for (const ingredient of ingredients) {
    const required = consumption.get(ingredient.id) ?? new Prisma.Decimal(0);
    const onHand = stockById.get(ingredient.id) ?? new Prisma.Decimal(0);
    const held = ingredient.retailVariant ? reserved.get(ingredient.retailVariant.id) ?? 0 : 0;
    const available = onHand.sub(held);
    if (required.greaterThan(available)) {
      shortages.push({
        ingredientId: ingredient.id,
        name: ingredient.name,
        unit: unitLabel(ingredient.baseUnit),
        missing: required.sub(Prisma.Decimal.max(available, 0)).toDecimalPlaces(2).toNumber(),
        ...(ingredient.retailVariant
          ? {
              pieces: {
                available: Math.max(0, Math.floor(available.toNumber())),
                reserved: held,
                productName: /^[uú]nica$/i.test(ingredient.retailVariant.name.trim())
                  ? ingredient.retailVariant.product.name
                  : `${ingredient.retailVariant.product.name} · ${ingredient.retailVariant.name}`,
              },
            }
          : {}),
      });
    }
  }
  return shortages;
}

function describePieceShortages(shortages: StockShortage[]) {
  return shortages.map((s) => describePieceShortage(s.pieces!)).join(", ");
}

function describeShortages(shortages: StockShortage[]) {
  return shortages.map((s) => `${s.name} (faltan ${s.missing} ${s.unit})`).join(", ");
}

// ¿Este empleado puede confirmar una venta con faltantes? Depende de
// Configuración → Inventario (shortagePolicy): cualquiera, solo quien tenga
// INVENTARIO_AJUSTAR (gerente/administrador) o nadie.
async function canOverrideShortage(employeeId: string, branchId: string) {
  const { shortagePolicy } = await getBusinessSettings();
  if (shortagePolicy === "BLOQUEAR") return false;
  if (shortagePolicy === "GERENTE") return hasPermission(employeeId, branchId, "INVENTARIO_AJUSTAR");
  return true;
}

async function assertStockOrAllowed(
  tx: Prisma.TransactionClient,
  consumption: Map<string, Prisma.Decimal>,
  allowShortage: boolean | undefined,
  employeeId: string,
  branchId: string,
  onlineOrderId?: string
) {
  const shortages = await findShortages(tx, consumption, onlineOrderId);
  if (shortages.length === 0) return;
  const pieces = shortages.filter((s) => s.pieces);
  if (pieces.length > 0) {
    throw new Error(`No hay piezas suficientes de Pet Shop: ${describePieceShortages(pieces)}. Quita las que sobran.`);
  }
  if (allowShortage && (await canOverrideShortage(employeeId, branchId))) return;
  if (allowShortage) {
    throw new Error(
      `No tienes permiso para vender sin insumos suficientes (${describeShortages(shortages)}). Pide a un gerente.`
    );
  }
  throw new Error(`${SHORTAGE_ERROR_PREFIX} ${describeShortages(shortages)}.`);
}

// Reglas de cobro de Configuración (Cobro, Descuentos, Impuestos) que el
// servidor vuelve a validar aunque el POS ya las aplique.
async function assertPaymentMethodsEnabled(payments: PaymentInput[]) {
  // Cada renglón por separado, no solo la suma: un pago dividido de
  // "EFECTIVO −$100 + TARJETA $200" cuadra con una cuenta de $100, pero
  // baja en $100 el efectivo esperado del corte y oculta un faltante.
  for (const p of payments) {
    if (typeof p.amount !== "number" || !Number.isFinite(p.amount) || p.amount < 0) {
      throw new Error("Cada pago debe ser un monto válido, mayor o igual a cero.");
    }
    if (!Object.values(PaymentMethod).includes(p.method)) {
      throw new Error("Método de pago inválido.");
    }
  }
  const { paymentMethods } = await getBusinessSettings();
  // VALE no se configura: se acepta siempre que traiga un vale válido.
  const disabled = payments.find((p) => p.method !== "VALE" && !paymentMethods.includes(p.method));
  if (disabled) {
    throw new Error(`El método de pago ${PAYMENT_METHOD_LABELS[disabled.method]} está desactivado en Configuración.`);
  }
}

// Valor del descuento manual: número finito y no negativo (un NaN pasaba
// las comparaciones de tope y de subtotal, que con NaN siempre dan false).
function manualDiscountValue(value: unknown): Prisma.Decimal {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new Error("El descuento debe ser un número mayor o igual a cero.");
  }
  return new Prisma.Decimal(value);
}

async function assertManualDiscountCap(discountTotal: Prisma.Decimal, discountableSubtotal: Prisma.Decimal) {
  const { maxManualDiscountPercent } = await getBusinessSettings();
  if (maxManualDiscountPercent === null) return;
  const cap = discountableSubtotal.mul(maxManualDiscountPercent).div(100);
  if (discountTotal.greaterThan(cap.add(0.005))) {
    throw new Error(`El descuento manual no puede pasar del ${maxManualDiscountPercent}% del subtotal.`);
  }
}

async function taxAmountFor(total: Prisma.Decimal) {
  return new Prisma.Decimal(includedTax(total.toNumber(), await getBusinessSettings()));
}

// Crea los SaleItem (+ modificadores + extras libres) de una ronda de
// items ya resueltos — reusado por createSale, openTab, addItemsToTab y
// closeTab (última ronda antes de cobrar).
async function persistSaleItems(tx: Prisma.TransactionClient, saleId: string, saleItemsData: ResolvedSaleItem[]) {
  for (const item of saleItemsData) {
    const createdItem = await tx.saleItem.create({
      data: {
        saleId,
        productVariantId: item.productVariantId,
        recipeVersionId: item.recipeVersionId,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        lineTotal: item.lineTotal,
        notes: item.notes,
        comboId: item.comboId,
        isWholesale: item.isWholesale ?? false,
        modifiers: {
          create: item.modifiers.map((m) => ({ modifierOptionId: m.modifierOptionId, priceDelta: m.priceDelta })),
        },
      },
    });

    if (item.extraIngredients.length > 0) {
      await tx.saleItemIngredientAdjustment.createMany({
        data: item.extraIngredients.map((extra) => ({
          saleItemId: createdItem.id,
          ingredientId: extra.ingredientId,
          type: "AGREGAR_EXTRA",
          quantity: extra.quantity,
          unit: extra.baseUnit,
          priceDelta: extra.priceDelta,
        })),
      });
    }
  }
}

// Aplica el consumo de inventario acumulado de una ronda — para una
// cuenta abierta, se llama una vez por ronda (la bebida se prepara al
// pedirse, no hasta que se cobra la cuenta completa).
async function applyConsumption(
  tx: Prisma.TransactionClient,
  consumption: Map<string, Prisma.Decimal>,
  context: { branchId: string; employeeId: string; shiftId: string; saleId: string }
) {
  for (const [ingredientId, quantity] of consumption.entries()) {
    const ingredient = await tx.ingredient.findUniqueOrThrow({ where: { id: ingredientId } });

    await tx.inventoryStock.upsert({
      where: { ingredientId_stockLocationId: { ingredientId, stockLocationId: DEFAULT_STOCK_LOCATION_ID } },
      update: { quantity: { decrement: quantity } },
      create: { ingredientId, stockLocationId: DEFAULT_STOCK_LOCATION_ID, quantity: quantity.negated() },
    });

    await tx.inventoryMovement.create({
      data: {
        type: "VENTA",
        ingredientId,
        stockLocationId: DEFAULT_STOCK_LOCATION_ID,
        quantity: quantity.negated(),
        unit: ingredient.baseUnit,
        branchId: context.branchId,
        employeeId: context.employeeId,
        shiftId: context.shiftId,
        notes: `Venta ${context.saleId}`,
      },
    });
  }
}

async function findSaleByClientRequestId(clientRequestId: string | undefined) {
  if (!clientRequestId) return null;
  return prisma.sale.findUnique({ where: { clientRequestId } });
}

function serializeSale(sale: {
  id: string;
  subtotal: Prisma.Decimal;
  discountTotal: Prisma.Decimal;
  total: Prisma.Decimal;
  createdAt: Date;
}) {
  // Server Actions solo pueden devolver datos serializables al cliente —
  // los campos Decimal de Prisma no lo son, así que se convierten aquí en
  // vez de reenviar el registro de Prisma tal cual.
  return {
    id: sale.id,
    subtotal: sale.subtotal.toNumber(),
    discountTotal: sale.discountTotal.toNumber(),
    total: sale.total.toNumber(),
    createdAt: sale.createdAt.toISOString(),
  };
}

// Todo corre en una sola transacción de Prisma: si falla el descuento de
// inventario, la venta tampoco se registra.
//
// Simplificaciones conocidas de este MVP (ver docs/CONTINUE.md):
//   - No hay impuestos todavía (el descuento sí — ver computeDiscount).
// Vista previa de precio para el carrito del POS — resolveSaleItems ya
// resuelve modificadores/extras/promociones automáticas, pero eso solo
// corre dentro de createSale/openTab/etc. al cobrar de verdad. Sin esto,
// el carrito solo sabe sumar quantity×unitPrice del lado del cliente, que
// NO refleja Paquetes/2x1/Día temático — el cajero vería un total
// distinto al que de verdad se cobra, y el monto que captura en efectivo
// no cuadraría con createSale (que sí exige que coincidan exactos). Es de
// solo lectura (ninguna de las consultas dentro de resolveSaleItems
// escribe nada), por eso se llama con el cliente de Prisma normal, sin
// transacción.
export const previewSaleTotal = safeAction(async function previewSaleTotal(
  employeeId: string,
  items: CreateSaleItemInput[],
  // Pedido en línea que se está cobrando (precio del pedido y sus apartados).
  onlineOrderId?: string,
  // Cliente elegido: si es mayorista, precio de mayoreo.
  customerId?: string
): Promise<{
  subtotal: number;
  discountableSubtotal: number;
  appliedPromotions: AppliedPromotion[];
  shortages: StockShortage[];
  // Si este empleado puede confirmar la venta aun con faltantes
  // (Configuración → Inventario).
  canOverrideShortage: boolean;
  // Cupón o puntos que ya trae el pedido en línea (no admite otro descuento).
  orderCoupon: { kind: "CUPON" | "PUNTOS"; label: string; amount: number; scope: TipDiscount["scope"] } | null;
  // Líneas ya con promociones, para la propina (lib/tips.ts).
  tipLines: TipLine[];
}> {
  await assertSessionEmployee(employeeId);
  if (items.length === 0) {
    return { subtotal: 0, discountableSubtotal: 0, appliedPromotions: [], shortages: [], canOverrideShortage: true, orderCoupon: null, tipLines: [] };
  }

  const { saleItemsData, subtotal, discountableSubtotal, appliedPromotions, consumption } = await resolveSaleItems(prisma, items, {
    strict: true,
    onlineOrderId,
    customerId,
  });
  const shortages = await findShortages(prisma, consumption, onlineOrderId);
  const orderCoupon = await orderCouponFor(prisma, onlineOrderId, saleItemsData);
  const orderPoints = orderCoupon ? null : await prisma.$transaction((tx) => orderPointsFor(tx, onlineOrderId, resolvedToDiscountLines(saleItemsData)));
  return {
    orderCoupon: orderCoupon
      ? { kind: "CUPON", label: orderCoupon.label, amount: orderCoupon.amount.toNumber(), scope: orderCoupon.scope }
      : orderPoints && orderPoints.quotes.length > 0
        ? {
            kind: "PUNTOS",
            label: `${orderPoints.points.toLocaleString("es-MX")} puntos`,
            amount: orderPoints.amount,
            // Los puntos solo pagan líneas de su negocio (para la propina).
            scope: { businessUnit: orderPoints.quotes[0].unit, productVariantId: null },
          }
        : null,
    tipLines: resolvedToDiscountLines(saleItemsData).map(toTipLine),
    subtotal: subtotal.toNumber(),
    discountableSubtotal: discountableSubtotal.toNumber(),
    appliedPromotions,
    shortages,
    canOverrideShortage:
      shortages.length === 0
        ? true
        : shortages.some((s) => s.pieces)
          ? false
          : await canOverrideShortage(employeeId, DEFAULT_BRANCH_ID),
  };
});

// Monto exacto que descontaría un cupón sobre la cuenta actual (ronda en el
// carrito + lo ya registrado de una cuenta abierta). Con el mismo cálculo
// que createSale/closeTab — los cupones con alcance (solo Cafetería / Pet
// Shop, o producto gratis) no se pueden estimar en el navegador con solo el
// subtotal. Lanza el mismo error que daría al cobrar.
export const previewDiscountCode = safeAction(async function previewDiscountCode(input: {
  employeeId: string;
  discountCodeId: string;
  customerId?: string;
  items: CreateSaleItemInput[];
  tabId?: string;
  onlineOrderId?: string;
}): Promise<{ amount: number }> {
  await assertSessionEmployee(input.employeeId);
  await requirePermission(input.employeeId, DEFAULT_BRANCH_ID, "DESCUENTO_APLICAR_CODIGO");
  const roundLines =
    input.items.length > 0 ? resolvedToDiscountLines(
          (await resolveSaleItems(prisma, input.items, { onlineOrderId: input.onlineOrderId, customerId: input.customerId })).saleItemsData
        ) : [];
  const tabLines = input.tabId ? await persistedDiscountLines(prisma, input.tabId) : [];
  // Mismo criterio que closeTab: si no se eligió cliente, cuenta el de la
  // cuenta abierta.
  const tab = input.tabId
    ? await prisma.sale.findUnique({ where: { id: input.tabId }, select: { customerId: true } })
    : null;
  const { amount } = await checkDiscountCode(prisma, {
    discountCodeId: input.discountCodeId,
    customerId: input.customerId || tab?.customerId || undefined,
    lines: [...tabLines, ...roundLines],
  });
  return { amount: amount.toNumber() };
});

// Saldo de puntos del cliente y cuánto puede usar en esta cuenta (Caja).
// Mismo cálculo que el cobro; al cobrar se vuelve a calcular.
export const previewPointsRedemption = safeAction(async function previewPointsRedemption(input: {
  employeeId: string;
  customerId: string;
  items: CreateSaleItemInput[];
  tabId?: string;
  onlineOrderId?: string;
}): Promise<{ wallet: WalletSummary; quotes: RedeemQuote[] }> {
  await assertSessionEmployee(input.employeeId);
  const roundLines =
    input.items.length > 0
      ? resolvedToDiscountLines(
          (await resolveSaleItems(prisma, input.items, { onlineOrderId: input.onlineOrderId, customerId: input.customerId })).saleItemsData
        )
      : [];
  const tabLines = input.tabId ? await persistedDiscountLines(prisma, input.tabId) : [];
  // Lo vencido sale del saldo antes de mostrarlo.
  await prisma.$transaction(async (tx) => {
    await lockCustomer(tx, input.customerId);
    await expireCustomerPoints(tx, input.customerId);
  });
  const [wallet, quotes] = await Promise.all([
    getWalletSummary(prisma, input.customerId),
    quoteForCustomer(prisma, input.customerId, [...tabLines, ...roundLines]),
  ]);
  return { wallet, quotes };
});

// Puntos de la venta recién cobrada, para el diálogo "Venta registrada".
export const fetchSaleLoyalty = safeAction(async function fetchSaleLoyalty(input: {
  employeeId: string;
  saleId: string;
}): Promise<SaleLoyaltySummary | null> {
  await assertSessionEmployee(input.employeeId);
  const sale = await prisma.sale.findUnique({ where: { id: input.saleId }, select: { customerId: true, status: true } });
  if (!sale?.customerId || sale.status !== "COMPLETADA") return null;
  return getSaleLoyaltySummary(prisma, input.saleId, sale.customerId);
});

export const createSale = safeAction(async function createSale(input: CreateSaleInput) {
  await assertSessionEmployee(input.employeeId);
  if (input.items.length === 0) {
    throw new Error("La venta no tiene productos.");
  }

  await requirePermission(input.employeeId, input.branchId, "VENTA_REALIZAR");

  const alreadyRegistered = await findSaleByClientRequestId(input.clientRequestId);
  if (alreadyRegistered) return serializeSale(alreadyRegistered);
  // PIN por venta: después del chequeo de reintento (un reintento de una
  // venta ya registrada no vuelve a pedir PIN).
  await assertPosIdentified();

  const { createdSale: sale } = await prisma.$transaction(async (tx) => {
    const shift = await tx.shift.findUnique({ where: { id: input.shiftId } });
    if (!shift || shift.status !== "ABIERTO" || shift.branchId !== input.branchId) {
      throw new Error("No hay un turno abierto válido para esta venta.");
    }
    // Primero el cliente (sus cupones y puntos), luego inventario: el mismo
    // orden que closeTab y cancelSale, para no bloquearse entre cajas.
    if (input.customerId) await lockCustomer(tx, input.customerId);

    const { saleItemsData, consumption, subtotal, discountableSubtotal } = await resolveSaleItems(tx, input.items, {
      strict: true,
      onlineOrderId: input.onlineOrderId,
      customerId: input.customerId,
    });
    await assertStockOrAllowed(tx, consumption, input.allowShortage, input.employeeId, input.branchId, input.onlineOrderId);

    // A domicilio: sin cliente con dirección no hay a dónde entregar
    // (QA-012). El POS guarda la dirección capturada antes de cobrar.
    if (input.orderType === "DOMICILIO") {
      const customer = input.customerId
        ? await tx.customer.findUnique({ where: { id: input.customerId } })
        : null;
      if (!customer) {
        throw new Error("Un pedido a domicilio necesita un cliente.");
      }
      if (!customer.address?.trim()) {
        throw new Error("Captura el domicilio de entrega del cliente.");
      }
    }

    // Descuento: código o manual, nunca ambos a la vez.
    if (input.discountCodeId && input.manualDiscount) {
      throw new Error("Solo se puede aplicar un tipo de descuento por venta.");
    }
    const orderCoupon = await orderCouponFor(tx, input.onlineOrderId, saleItemsData);
    if (orderCoupon && (input.discountCodeId || input.manualDiscount || input.redeemPoints)) {
      throw new Error(`El pedido ${orderCoupon.folio} ya trae un cupón: no admite otro descuento.`);
    }
    if (orderCoupon?.customerId && orderCoupon.customerId !== input.customerId) {
      throw new Error(`El cupón del pedido ${orderCoupon.folio} es de su cliente: cobra el pedido a su nombre.`);
    }
    // Puntos que el cliente apartó al pedir (lib/online-order-points.ts).
    const orderPoints = orderCoupon ? null : await orderPointsFor(tx, input.onlineOrderId, resolvedToDiscountLines(saleItemsData));
    if (orderPoints && (input.discountCodeId || input.manualDiscount || input.redeemPoints)) {
      throw new Error(`El pedido ${orderPoints.folio} ya se paga en parte con puntos: no admite otro descuento.`);
    }
    if (orderPoints && orderPoints.customerId !== input.customerId) {
      throw new Error(`Los puntos del pedido ${orderPoints.folio} son de su cliente: cobra el pedido a su nombre.`);
    }

    const orderCouponUsed = orderCoupon !== null && orderCoupon.amount.greaterThan(0);
    let discountTotal = orderCoupon?.amount ?? new Prisma.Decimal(0);
    let manualDiscountData: {
      type: DiscountType;
      value: Prisma.Decimal;
      reason: ManualDiscountReason;
      authorizedById: string;
    } | null = null;

    // El código/descuento manual se calcula solo sobre discountableSubtotal
    // (el subtotal SIN las líneas que ya recibieron una promoción
    // automática — Paquetes/2x1/Día temático, ver applyPromotions) para
    // que una línea nunca lleve dos descuentos a la vez.
    if (input.discountCodeId) {
      await requirePermission(input.employeeId, input.branchId, "DESCUENTO_APLICAR_CODIGO");
      discountTotal = await validateAndConsumeDiscountCode(tx, {
        discountCodeId: input.discountCodeId,
        customerId: input.customerId,
        lines: resolvedToDiscountLines(saleItemsData),
      });
    }

    if (input.manualDiscount) {
      const authorizer = await findEmployeeByPin(input.manualDiscount.authorizingPin);
      if (!authorizer) {
        throw new Error("PIN de autorización incorrecto.");
      }
      await requirePermission(authorizer.id, input.branchId, "DESCUENTO_MANUAL");

      const value = manualDiscountValue(input.manualDiscount.value);
      discountTotal = computeDiscount(input.manualDiscount.type, value, discountableSubtotal);
      await assertManualDiscountCap(discountTotal, discountableSubtotal);
      manualDiscountData = {
        type: input.manualDiscount.type,
        value,
        reason: input.manualDiscount.reason,
        authorizedById: authorizer.id,
      };
    }

    const redemption = orderPoints
      ? orderPoints.points > 0
        ? orderPoints
        : null
      : await redemptionForSale(tx, input, input.customerId, resolvedToDiscountLines(saleItemsData));
    if (redemption) discountTotal = new Prisma.Decimal(redemption.amount);

    if (discountTotal.lessThan(0) || discountTotal.greaterThan(discountableSubtotal)) {
      throw new Error("El descuento no puede ser mayor al subtotal de la venta.");
    }

    const total = subtotal.sub(discountTotal);

    const tipAmount = validateTipAmount(input.tipAmount, resolvedToDiscountLines(saleItemsData));
    await assertPaymentMethodsEnabled(input.payments);
    const taxAmount = await taxAmountFor(total);
    const paymentsTotal = input.payments.reduce((sum, p) => sum + p.amount, 0);
    // Escrito al revés a propósito: con un monto NaN la comparación "> 0.01"
    // da false y dejaba pasar la venta.
    if (!(Math.abs(paymentsTotal - total.add(tipAmount).toNumber()) <= 0.01)) {
      throw new Error("El total pagado no coincide con el total de la venta más la propina.");
    }

    if (input.onlineOrderId) await assertOnlinePaymentApplied(tx, input.onlineOrderId, input.payments);

    const createdSale = await tx.sale.create({
      data: {
        branchId: input.branchId,
        shiftId: input.shiftId,
        employeeId: input.employeeId,
        orderType: input.orderType,
        // Mesa o nombre del pedido (Para llevar / A domicilio), máx. 60.
        tableNumber: input.tableNumber?.trim().slice(0, 60) || null,
        domicilioOrigen: input.orderType === "DOMICILIO" ? input.domicilioOrigen ?? null : null,
        customerId: input.customerId || null,
        discountCodeId: orderCoupon ? (orderCouponUsed ? orderCoupon.codeId : null) : input.discountCodeId || null,
        subtotal,
        discountTotal,
        pointsRedeemed: redemption?.points ?? 0,
        pointsDiscount: redemption?.amount ?? 0,
        total,
        tipAmount,
        taxAmount,
        clientRequestId: input.clientRequestId || null,
        ...(manualDiscountData ? { manualDiscount: { create: manualDiscountData } } : {}),
        payments: { create: await persistablePayments(tx, input.payments, tipAmount, input.onlineOrderId) },
      },
    });

    if (manualDiscountData) {
      await recordAudit(
        {
          action: "ventas.descuento_manual",
          actorId: manualDiscountData.authorizedById,
          summary: `Descuento manual de $${discountTotal.toFixed(2)} en la venta ${saleFolio(createdSale.id)}: ${manualDiscountData.reason || "sin motivo"}`,
          entityType: "Sale",
          entityId: createdSale.id,
          details: {
            tipo: manualDiscountData.type,
            valor: manualDiscountData.value.toNumber(),
            descuento: discountTotal.toNumber(),
            cobro: input.employeeId,
          },
        },
        tx
      );
    }

    await persistSaleItems(tx, createdSale.id, saleItemsData);
    await applyConsumption(tx, consumption, {
      branchId: input.branchId,
      employeeId: input.employeeId,
      shiftId: input.shiftId,
      saleId: createdSale.id,
    });

    if (orderPoints && input.onlineOrderId) await settleOrderPoints(tx, input.onlineOrderId, createdSale.id, orderPoints);
    else if (redemption && input.customerId) await recordRedemption(tx, createdSale.id, input.customerId, redemption.quotes);
    if (input.customerId) await awardSalePoints(tx, createdSale.id, input.customerId);

    // En caja se quitó todo lo que descontaba su cupón: no se gastó.
    if (orderCoupon && input.onlineOrderId && !orderCouponUsed) await releaseOrderCoupon(tx, input.onlineOrderId);

    if (input.onlineOrderId) {
      const { count } = await tx.onlineOrder.updateMany({
        where: { id: input.onlineOrderId, status: { in: ["NUEVO", "LISTO"] }, saleId: null },
        data: { status: "ENTREGADO", saleId: createdSale.id, closedAt: new Date() },
      });
      if (count === 0) throw new Error("Ese pedido en línea ya se cobró o se canceló.");
    }

    return { createdSale };
  });

  await consumePosIdentification();
  // Cajón de dinero (lib/cash-drawer.ts): se abre al cobrar en efectivo.
  if (input.payments.some((p) => p.method === "EFECTIVO" && p.amount > 0)) openCashDrawerAfterCash();
  revalidatePath("/pos");
  if (input.onlineOrderId) revalidatePath("/pedidos");
  return serializeSale(sale);
});

// -----------------------------------------------------------------------
// Cuentas abiertas (Mesa) — "cambios para la sección de punto de venta":
// una cuenta puede quedar abierta (Sale.status = ABIERTA) para seguir
// agregando rondas de productos y cobrarla después, mientras el cajero
// atiende otras cuentas en paralelo. El inventario se descuenta ronda
// por ronda (la bebida se prepara al pedirse), no hasta que se cobra.
// -----------------------------------------------------------------------

export type OpenTabInput = {
  // Id del intento de "dejar cuenta en espera" (ver Sale.clientRequestId):
  // un reintento con el mismo id regresa la cuenta ya creada en vez de
  // duplicarla (y, de paso, de abrir dos cuentas con la misma referencia).
  clientRequestId?: string;
  // El cajero ya vio la advertencia de insumos insuficientes y decidió
  // vender de todos modos (ver findShortages).
  allowShortage?: boolean;
  branchId: string;
  shiftId: string;
  employeeId: string;
  // Número de mesa (CONSUMO_LOCAL) o una referencia libre — nombre, nota —
  // para identificar un "Para llevar"/"A domicilio" dejado en espera
  // (D7, "mistake recovery"): antes solo Mesa se podía pausar, y un
  // cliente que se alejaba a medio pedido obligaba a perder el carrito o
  // bloquear la caja con él.
  tableNumber: string;
  orderType: SaleOrderType;
  domicilioOrigen?: DomicilioOrigen;
  items: CreateSaleItemInput[];
  customerId?: string;
};

export const openTab = safeAction(async function openTab(input: OpenTabInput) {
  await assertSessionEmployee(input.employeeId);
  if (input.items.length === 0) {
    throw new Error("La cuenta no tiene productos.");
  }
  if (!input.tableNumber.trim()) {
    throw new Error(
      input.orderType === "CONSUMO_LOCAL"
        ? "Captura el número de mesa para dejar la cuenta abierta."
        : "Captura un nombre o nota para dejar el pedido en espera."
    );
  }

  await requirePermission(input.employeeId, input.branchId, "VENTA_REALIZAR");

  const alreadyOpened = await findSaleByClientRequestId(input.clientRequestId);
  if (alreadyOpened) return { ...serializeSale(alreadyOpened), tableNumber: alreadyOpened.tableNumber };
  await assertPosIdentified();

  const sale = await prisma.$transaction(async (tx) => {
    const shift = await tx.shift.findUnique({ where: { id: input.shiftId } });
    if (!shift || shift.status !== "ABIERTO" || shift.branchId !== input.branchId) {
      throw new Error("No hay un turno abierto válido para esta cuenta.");
    }

    // Dos cuentas en espera con la misma referencia son ambiguas al
    // retomarlas/cobrarlas. Una mesa ocupada se rechaza (hay que retomar su
    // cuenta); un nombre repetido fuera de Mesa — p. ej. dos pedidos del
    // mismo cliente, cuya referencia es su nombre — se guarda como
    // "Nombre (2)", "Nombre (3)"…
    const baseReference = input.tableNumber.trim();
    async function referenceTaken(reference: string) {
      return tx.sale.findFirst({
        where: {
          branchId: input.branchId,
          status: "ABIERTA",
          tableNumber: { equals: reference, mode: "insensitive" },
        },
        select: { id: true },
      });
    }
    let tableNumber = baseReference;
    if (await referenceTaken(tableNumber)) {
      if (input.orderType === "CONSUMO_LOCAL") {
        throw new Error(
          `La mesa ${tableNumber} ya tiene una cuenta abierta. Retómala desde "Cuentas en espera" para agregarle productos.`
        );
      }
      let n = 2;
      while (await referenceTaken(`${baseReference} (${n})`)) n += 1;
      tableNumber = `${baseReference} (${n})`;
    }

    // A domicilio: sin cliente con dirección no hay a dónde entregar —
    // mejor detenerlo aquí que dejarlo "en espera" sin poder cerrarse
    // nunca (ver el mismo chequeo en closeTab).
    if (input.orderType === "DOMICILIO") {
      const customer = input.customerId
        ? await tx.customer.findUnique({ where: { id: input.customerId } })
        : null;
      if (!customer) {
        throw new Error("Un pedido a domicilio necesita un cliente.");
      }
      if (!customer.address?.trim()) {
        throw new Error("Captura el domicilio de entrega del cliente.");
      }
    }

    const { saleItemsData, consumption, subtotal } = await resolveSaleItems(tx, input.items, { strict: true, customerId: input.customerId });
    await assertStockOrAllowed(tx, consumption, input.allowShortage, input.employeeId, input.branchId);

    const createdSale = await tx.sale.create({
      data: {
        branchId: input.branchId,
        shiftId: input.shiftId,
        employeeId: input.employeeId,
        status: "ABIERTA",
        orderType: input.orderType,
        tableNumber,
        domicilioOrigen: input.orderType === "DOMICILIO" ? input.domicilioOrigen ?? null : null,
        customerId: input.customerId || null,
        subtotal,
        discountTotal: 0,
        total: subtotal,
        clientRequestId: input.clientRequestId || null,
      },
    });

    await persistSaleItems(tx, createdSale.id, saleItemsData);
    await applyConsumption(tx, consumption, {
      branchId: input.branchId,
      employeeId: input.employeeId,
      shiftId: input.shiftId,
      saleId: createdSale.id,
    });

    return createdSale;
  });

  await consumePosIdentification();
  revalidatePath("/pos");
  return { ...serializeSale(sale), tableNumber: sale.tableNumber };
});

// Para cerrar una cuenta abierta (closeTab): el descuento de código/manual
// se calcula sobre el subtotal acumulado de TODAS las rondas ya
// persistidas, no solo la última — así que hay que re-derivar qué líneas
// ya persistidas recibieron una promoción automática (Paquetes/2x1/Día
// temático) para excluirlas, igual que discountableSubtotal en
// resolveSaleItems/applyPromotions. No hace falta una columna nueva: un
// SaleItem con comboId (Paquetes) o cuyo lineTotal ya no es
// unitPrice×quantity (2x1/Día temático, la única forma en que eso pasa
// para una línea sin modificadores que sumen al precio) ya quedó
// marcado por una promoción.
async function computeDiscountableSubtotal(tx: Prisma.TransactionClient, saleId: string): Promise<Prisma.Decimal> {
  const items = await tx.saleItem.findMany({ where: { saleId } });
  return items.reduce((sum, item) => {
    const hasPromotion = item.comboId !== null || !item.lineTotal.equals(item.unitPrice.mul(item.quantity));
    return hasPromotion ? sum : sum.add(item.lineTotal);
  }, new Prisma.Decimal(0));
}

async function loadOpenTab(tx: Prisma.TransactionClient, saleId: string, branchId: string, shiftId: string) {
  // Toma la fila de la cuenta (UPDATE sin cambios, condicionado a seguir
  // abierta) antes de leerla: una anulación, otra ronda o un cobro en otra
  // caja esperan a que esta transacción termine, y si la cuenta ya se cerró
  // o anuló, aquí se entera en vez de sobrescribirla.
  await tx.sale.updateMany({ where: { id: saleId, status: "ABIERTA" }, data: { status: "ABIERTA" } });
  const sale = await tx.sale.findUniqueOrThrow({ where: { id: saleId } });
  if (sale.status !== "ABIERTA") {
    throw new Error("Esta cuenta ya no está abierta.");
  }
  if (sale.branchId !== branchId || sale.shiftId !== shiftId) {
    throw new Error("Esta cuenta no pertenece al turno/sucursal actual.");
  }
  return sale;
}

export type AddItemsToTabInput = {
  // Id de esta ronda (ver Sale.lastRoundRequestId): un reintento con el
  // mismo id no vuelve a agregar los productos.
  clientRequestId?: string;
  // El cajero ya vio la advertencia de insumos insuficientes y decidió
  // vender de todos modos (ver findShortages).
  allowShortage?: boolean;
  saleId: string;
  branchId: string;
  shiftId: string;
  employeeId: string;
  items: CreateSaleItemInput[];
};

export const addItemsToTab = safeAction(async function addItemsToTab(input: AddItemsToTabInput) {
  await assertSessionEmployee(input.employeeId);
  if (input.items.length === 0) {
    throw new Error("La ronda no tiene productos.");
  }

  await requirePermission(input.employeeId, input.branchId, "VENTA_REALIZAR");

  // Reintento de una ronda que ya entró: se regresa sin pedir PIN otra vez.
  if (input.clientRequestId) {
    const applied = await prisma.sale.findFirst({
      where: { id: input.saleId, lastRoundRequestId: input.clientRequestId },
    });
    if (applied) return serializeSale(applied);
  }
  await assertPosIdentified();

  const sale = await prisma.$transaction(async (tx) => {
    const existing = await loadOpenTab(tx, input.saleId, input.branchId, input.shiftId);

    // Reintento tras un corte de red (ver useConnectionStatus/
    // checkout-form.tsx): esta ronda ya se aplicó, no hay que repetirla.
    if (input.clientRequestId && existing.lastRoundRequestId === input.clientRequestId) {
      return existing;
    }

    const { saleItemsData, consumption, subtotal } = await resolveSaleItems(tx, input.items, { strict: true, customerId: existing.customerId });
    await assertStockOrAllowed(tx, consumption, input.allowShortage, input.employeeId, input.branchId);

    await persistSaleItems(tx, existing.id, saleItemsData);
    await applyConsumption(tx, consumption, {
      branchId: input.branchId,
      employeeId: input.employeeId,
      shiftId: input.shiftId,
      saleId: existing.id,
    });

    return tx.sale.update({
      where: { id: existing.id },
      data: {
        subtotal: existing.subtotal.add(subtotal),
        total: existing.total.add(subtotal),
        lastRoundRequestId: input.clientRequestId || null,
      },
    });
  });

  await consumePosIdentification();
  revalidatePath("/pos");
  return serializeSale(sale);
});

export type CloseTabInput = {
  // Id del intento de cobro (ver Sale.clientRequestId): un reintento con
  // el mismo id regresa la venta ya registrada en vez de duplicarla.
  clientRequestId?: string;
  // El cajero ya vio la advertencia de insumos insuficientes y decidió
  // vender de todos modos (ver findShortages).
  allowShortage?: boolean;
  saleId: string;
  branchId: string;
  shiftId: string;
  employeeId: string;
  // Última ronda de productos, si se agrega justo al cobrar.
  items?: CreateSaleItemInput[];
  payments: PaymentInput[];
  tipAmount?: number;
  customerId?: string;
  discountCodeId?: string;
  manualDiscount?: ManualDiscountInput;
  redeemPoints?: boolean;
};

export const closeTab = safeAction(async function closeTab(input: CloseTabInput) {
  await assertSessionEmployee(input.employeeId);

  await requirePermission(input.employeeId, input.branchId, "VENTA_REALIZAR");

  // Reintento de un cobro que sí se registró (la respuesta se perdió): la
  // cuenta ya está COMPLETADA con este mismo id — se regresa tal cual.
  const alreadyClosed = await findSaleByClientRequestId(input.clientRequestId);
  if (alreadyClosed && alreadyClosed.id === input.saleId) return serializeSale(alreadyClosed);
  await assertPosIdentified();

  const { closedSale: sale } = await prisma.$transaction(async (tx) => {
    let existing = await loadOpenTab(tx, input.saleId, input.branchId, input.shiftId);
    const tabCustomerId = input.customerId || existing.customerId;
    if (tabCustomerId) await lockCustomer(tx, tabCustomerId);

    if (input.items && input.items.length > 0) {
      const { saleItemsData, consumption, subtotal: roundSubtotal } = await resolveSaleItems(tx, input.items, { strict: true, customerId: tabCustomerId });
      await assertStockOrAllowed(tx, consumption, input.allowShortage, input.employeeId, input.branchId);
      await persistSaleItems(tx, existing.id, saleItemsData);
      await applyConsumption(tx, consumption, {
        branchId: input.branchId,
        employeeId: input.employeeId,
        shiftId: input.shiftId,
        saleId: existing.id,
      });
      existing = await tx.sale.update({
        where: { id: existing.id },
        data: { subtotal: existing.subtotal.add(roundSubtotal), total: existing.total.add(roundSubtotal) },
      });
    }

    // A domicilio: sin cliente con dirección no hay a dónde entregar
    // (mismo criterio que createSale) — aplica también a un pedido a
    // domicilio que se dejó en espera (openTab) y se cierra aquí.
    if (existing.orderType === "DOMICILIO") {
      const domicilioCustomerId = input.customerId || existing.customerId || undefined;
      const customer = domicilioCustomerId
        ? await tx.customer.findUnique({ where: { id: domicilioCustomerId } })
        : null;
      if (!customer) {
        throw new Error("Un pedido a domicilio necesita un cliente.");
      }
      if (!customer.address?.trim()) {
        throw new Error("Captura el domicilio de entrega del cliente.");
      }
    }

    // El subtotal acumulado de toda la cuenta (todas las rondas) es la
    // base del total — una cuenta abierta no carga descuento hasta que
    // se cierra.
    const subtotal = existing.subtotal;
    // El código/descuento manual, en cambio, solo se calcula sobre lo
    // que NO recibió ya una promoción automática en alguna ronda previa
    // (ver computeDiscountableSubtotal) — misma regla de "no apilar"
    // que createSale.
    const discountableSubtotal = await computeDiscountableSubtotal(tx, existing.id);

    if (input.discountCodeId && input.manualDiscount) {
      throw new Error("Solo se puede aplicar un tipo de descuento por venta.");
    }

    let discountTotal = new Prisma.Decimal(0);
    let manualDiscountData: {
      type: DiscountType;
      value: Prisma.Decimal;
      reason: ManualDiscountReason;
      authorizedById: string;
    } | null = null;

    if (input.discountCodeId) {
      await requirePermission(input.employeeId, input.branchId, "DESCUENTO_APLICAR_CODIGO");
      discountTotal = await validateAndConsumeDiscountCode(tx, {
        discountCodeId: input.discountCodeId,
        customerId: input.customerId || existing.customerId || undefined,
        lines: await persistedDiscountLines(tx, existing.id),
      });
    }

    if (input.manualDiscount) {
      const authorizer = await findEmployeeByPin(input.manualDiscount.authorizingPin);
      if (!authorizer) {
        throw new Error("PIN de autorización incorrecto.");
      }
      await requirePermission(authorizer.id, input.branchId, "DESCUENTO_MANUAL");

      const value = manualDiscountValue(input.manualDiscount.value);
      discountTotal = computeDiscount(input.manualDiscount.type, value, discountableSubtotal);
      await assertManualDiscountCap(discountTotal, discountableSubtotal);
      manualDiscountData = {
        type: input.manualDiscount.type,
        value,
        reason: input.manualDiscount.reason,
        authorizedById: authorizer.id,
      };
    }

    const redemption = await redemptionForSale(
      tx,
      input,
      input.customerId || existing.customerId,
      input.redeemPoints ? await persistedDiscountLines(tx, existing.id) : []
    );
    if (redemption) discountTotal = new Prisma.Decimal(redemption.amount);

    if (discountTotal.lessThan(0) || discountTotal.greaterThan(discountableSubtotal)) {
      throw new Error("El descuento no puede ser mayor al subtotal de la cuenta.");
    }

    const total = subtotal.sub(discountTotal);

    const tipAmount = validateTipAmount(input.tipAmount, input.tipAmount ? await persistedDiscountLines(tx, existing.id) : []);
    await assertPaymentMethodsEnabled(input.payments);
    const taxAmount = await taxAmountFor(total);
    const paymentsTotal = input.payments.reduce((sum, p) => sum + p.amount, 0);
    // Escrito al revés a propósito: con un monto NaN la comparación "> 0.01"
    // da false y dejaba pasar la venta.
    if (!(Math.abs(paymentsTotal - total.add(tipAmount).toNumber()) <= 0.01)) {
      throw new Error("El total pagado no coincide con el total de la cuenta más la propina.");
    }

    const customerId = input.customerId || existing.customerId || null;

    const closedSale = await tx.sale.update({
      where: { id: existing.id },
      data: {
        status: "COMPLETADA",
        clientRequestId: input.clientRequestId || null,
        discountTotal,
        pointsRedeemed: redemption?.points ?? 0,
        pointsDiscount: redemption?.amount ?? 0,
        total,
        tipAmount,
        taxAmount,
        customerId,
        discountCodeId: input.discountCodeId || null,
        ...(manualDiscountData ? { manualDiscount: { create: manualDiscountData } } : {}),
        payments: { create: await persistablePayments(tx, input.payments, tipAmount) },
      },
    });

    if (manualDiscountData) {
      await recordAudit(
        {
          action: "ventas.descuento_manual",
          actorId: manualDiscountData.authorizedById,
          summary: `Descuento manual de $${discountTotal.toFixed(2)} en la venta ${saleFolio(closedSale.id)}: ${manualDiscountData.reason || "sin motivo"}`,
          entityType: "Sale",
          entityId: closedSale.id,
          details: {
            tipo: manualDiscountData.type,
            valor: manualDiscountData.value.toNumber(),
            descuento: discountTotal.toNumber(),
            cobro: input.employeeId,
          },
        },
        tx
      );
    }

    if (redemption && customerId) await recordRedemption(tx, closedSale.id, customerId, redemption.quotes);
    if (customerId) await awardSalePoints(tx, closedSale.id, customerId);

    return { closedSale };
  });

  await consumePosIdentification();
  if (input.payments.some((p) => p.method === "EFECTIVO" && p.amount > 0)) openCashDrawerAfterCash();
  revalidatePath("/pos");
  return serializeSale(sale);
});

export type OpenTabSummary = {
  id: string;
  tableNumber: string | null;
  orderType: SaleOrderType;
  domicilioOrigen: DomicilioOrigen | null;
  customerName: string | null;
  total: number;
  itemCount: number;
  createdAt: string;
};

export const listOpenTabs = safeAction(async function listOpenTabs(branchId: string): Promise<OpenTabSummary[]> {
  const employeeId = await getSessionEmployeeId();
  if (!employeeId) {
    throw new SessionExpiredError("Necesitas iniciar sesión para ver las cuentas en espera.");
  }

  const sales = await prisma.sale.findMany({
    where: { branchId, status: "ABIERTA" },
    orderBy: { createdAt: "asc" },
    include: { _count: { select: { items: true } }, customer: { select: { name: true } } },
  });

  return sales.map((sale) => ({
    id: sale.id,
    tableNumber: sale.tableNumber,
    orderType: sale.orderType,
    domicilioOrigen: sale.domicilioOrigen,
    customerName: sale.customer?.name ?? null,
    total: sale.total.toNumber(),
    itemCount: sale._count.items,
    createdAt: sale.createdAt.toISOString(),
  }));
});

export type OpenTabItem = {
  id: string;
  productVariantId: string | null;
  // Lo que contiene el producto, para la alerta de alergias (lib/allergens.ts).
  allergenTags: string[];
  productVariantName: string;
  temperature: VariantTemperature | null;
  productName: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  modifierNames: string[];
  notes: string | null;
  // Para la propina (lib/tips.ts): negocio, si admite descuento y si es envío.
  businessUnit: BusinessUnit;
  discountable: boolean;
  isDelivery: boolean;
};

export type OpenTabDetail = {
  id: string;
  tableNumber: string | null;
  total: number;
  // Cliente ligado a la cuenta: al retomarla, el POS lo vuelve a
  // seleccionar (sus cupones y sus puntos).
  customer: CustomerOption | null;
  items: OpenTabItem[];
};

// Resumen de lo ya registrado en una cuenta abierta — al retomarla, el
// cajero lo revisa (y puede corregirlo, ver removeTabItem/
// updateTabItemQuantity abajo) antes de cobrar, para rectificar con el
// cliente que todo esté bien.
export const getTabDetail = safeAction(async function getTabDetail(saleId: string): Promise<OpenTabDetail> {
  if (!(await getSessionEmployeeId())) {
    throw new SessionExpiredError("Necesitas iniciar sesión para ver la cuenta.");
  }
  const sale = await prisma.sale.findUniqueOrThrow({
    where: { id: saleId },
    include: {
      customer: { include: CUSTOMER_OPTION_INCLUDE },
      items: {
        include: {
          productVariant: { include: { product: { include: { category: { select: { businessUnit: true } } } } } },
          modifiers: { include: { modifierOption: true } },
        },
      },
    },
  });

  return {
    id: sale.id,
    tableNumber: sale.tableNumber,
    total: sale.total.toNumber(),
    customer: sale.customer ? toCustomerOption(sale.customer) : null,
    items: sale.items.map((item) => ({
      id: item.id,
      productVariantId: item.productVariantId,
      allergenTags: item.productVariant?.product.allergenTags ?? [],
      productVariantName: item.productVariant?.name ?? "(producto eliminado)",
      temperature: item.productVariant?.temperature ?? null,
      productName: item.productVariant?.product.name ?? "",
      quantity: item.quantity,
      unitPrice: item.unitPrice.toNumber(),
      lineTotal: item.lineTotal.toNumber(),
      modifierNames: item.modifiers.map((m) => m.modifierOption.name),
      notes: item.notes,
      // Mismos criterios que persistedDiscountLines.
      businessUnit: item.productVariant?.product.category.businessUnit ?? "CAFE",
      discountable: item.comboId === null && item.lineTotal.equals(item.unitPrice.mul(item.quantity)),
      isDelivery: item.productVariant?.productId === DELIVERY_PRODUCT_ID,
    })),
  };
});

// Ingredientes/modificadores/extras ya guardados de un SaleItem, en el
// shape que resolveSaleItems espera — para poder recalcular su consumo
// de inventario a una cantidad dada (la que tenía, o una nueva).
type ReconstructedTabItem = {
  productVariantId: string;
  modifierOptionIds: string[];
  extraIngredients: { ingredientId: string; quantity: number; unit: UnitOfMeasure }[];
};

async function reconstructTabItem(
  tx: Prisma.TransactionClient,
  item: { id: string; productVariantId: string | null; modifiers: { modifierOptionId: string }[] }
): Promise<ReconstructedTabItem | null> {
  if (!item.productVariantId) return null;
  const adjustments = await tx.saleItemIngredientAdjustment.findMany({ where: { saleItemId: item.id } });
  return {
    productVariantId: item.productVariantId,
    modifierOptionIds: item.modifiers.map((m) => m.modifierOptionId),
    extraIngredients: adjustments.map((a) => ({
      ingredientId: a.ingredientId,
      quantity: a.quantity.toNumber(),
      unit: a.unit,
    })),
  };
}

// Consumo de inventario que un item ya guardado causaría a una cantidad
// dada — reusa resolveSaleItems tal cual con un solo item sintético.
// Simplificación aceptada: usa la receta ACTIVA actual del producto, no
// la versión exacta (`SaleItem.recipeVersionId`) que se usó al
// agregarlo — si nadie edita esa receta entre que se agrega el item y
// se corrige (lo normal dentro de una misma cuenta abierta), da el
// mismo resultado.
async function computeTabItemConsumption(
  tx: Prisma.TransactionClient,
  reconstructed: ReconstructedTabItem,
  quantity: number
): Promise<Map<string, Prisma.Decimal>> {
  const { consumption } = await resolveSaleItems(tx, [{ ...reconstructed, quantity }]);
  return consumption;
}

// Aplica un delta de consumo (positivo = consumir más del inventario,
// negativo = regresar/restockear) — mismo criterio de signo que
// applyConsumption (quantity positiva ahí siempre resta del stock), solo
// que aquí el valor puede ser negativo para las correcciones de cuentas
// abiertas (quitar/ajustar cantidad de un producto ya registrado).
async function applyConsumptionDelta(
  tx: Prisma.TransactionClient,
  delta: Map<string, Prisma.Decimal>,
  context: { branchId: string; employeeId: string; shiftId: string; saleId: string }
) {
  for (const [ingredientId, quantity] of delta.entries()) {
    if (quantity.isZero()) continue;
    await tx.inventoryStock.update({
      where: { ingredientId_stockLocationId: { ingredientId, stockLocationId: DEFAULT_STOCK_LOCATION_ID } },
      data: { quantity: { decrement: quantity } },
    });
    const ingredient = await tx.ingredient.findUniqueOrThrow({ where: { id: ingredientId } });
    await tx.inventoryMovement.create({
      data: {
        type: "VENTA",
        ingredientId,
        stockLocationId: DEFAULT_STOCK_LOCATION_ID,
        quantity: quantity.negated(),
        unit: ingredient.baseUnit,
        branchId: context.branchId,
        employeeId: context.employeeId,
        shiftId: context.shiftId,
        notes: `Corrección cuenta ${context.saleId}`,
      },
    });
  }
}

function subtractConsumption(
  a: Map<string, Prisma.Decimal>,
  b: Map<string, Prisma.Decimal>
): Map<string, Prisma.Decimal> {
  const delta = new Map<string, Prisma.Decimal>();
  for (const ingredientId of new Set([...a.keys(), ...b.keys()])) {
    const d = (a.get(ingredientId) ?? new Prisma.Decimal(0)).sub(b.get(ingredientId) ?? new Prisma.Decimal(0));
    if (!d.isZero()) delta.set(ingredientId, d);
  }
  return delta;
}

async function deleteSaleItemChildren(tx: Prisma.TransactionClient, saleItemId: string) {
  await tx.saleItemModifier.deleteMany({ where: { saleItemId } });
  await tx.saleItemIngredientAdjustment.deleteMany({ where: { saleItemId } });
}

export type RemoveTabItemInput = {
  saleItemId: string;
  branchId: string;
  shiftId: string;
  employeeId: string;
  // PIN de quien autoriza (VENTA_CANCELAR) — solo hace falta pasada la
  // ventana de corrección libre (ver authorizeTabCorrection).
  authorizingPin?: string;
};

// Quien autoriza anulaciones y correcciones: VENTA_CANCELAR (gerente o
// administrador en la matriz de roles).
async function requireCancelAuthorizer(authorizerId: string, branchId: string) {
  if (!(await hasPermission(authorizerId, branchId, "VENTA_CANCELAR"))) {
    throw new Error("Ese PIN no puede autorizar: pide el de un gerente o administrador.");
  }
}

// Quitar o reducir un producto que lleva más de TAB_FREE_CORRECTION_MINUTES
// en la cuenta ya no es un error de captura: es la forma clásica de cobrar
// de menos algo que sí se sirvió. Exige el PIN de otra persona con
// VENTA_CANCELAR (sin PIN si quien opera es gerente/administrador).
// Regresa quién autorizó, o null si fue dentro de la ventana libre.
async function authorizeTabCorrection(
  item: { createdAt: Date },
  employeeId: string,
  branchId: string,
  authorizingPin: string | undefined
): Promise<string | null> {
  if (Date.now() - item.createdAt.getTime() < TAB_FREE_CORRECTION_MINUTES * 60_000) return null;
  // Gerente/administrador corrigen sin pedirle a nadie. Un barista no:
  // necesita el PIN de otra persona con VENTA_CANCELAR (gerente o
  // administrador en la matriz de roles).
  const role = await prisma.employeeBranch.findUnique({
    where: { employeeId_branchId: { employeeId, branchId } },
    select: { role: { select: { name: true } } },
  });
  if (role?.role.name === "ADMINISTRADOR" || role?.role.name === "GERENTE") return employeeId;
  const pin = authorizingPin?.trim();
  if (!pin) {
    throw new Error(
      `${AUTHORIZATION_REQUIRED_PREFIX} Este producto lleva más de ${TAB_FREE_CORRECTION_MINUTES} minutos en la cuenta. Pide a un gerente o administrador que ingrese su PIN.`
    );
  }
  const authorizer = await findEmployeeByPin(pin);
  if (!authorizer) throw new Error("PIN de autorización incorrecto.");
  if (authorizer.id === employeeId) throw new Error("La autorización debe ser de otra persona.");
  await requireCancelAuthorizer(authorizer.id, branchId);
  return authorizer.id;
}

const TAB_ITEM_VOID_INCLUDE = {
  modifiers: true,
  productVariant: { select: { name: true, product: { select: { name: true } } } },
} satisfies Prisma.SaleItemInclude;

function voidDescription(item: { productVariant: { name: string; product: { name: string } } | null }) {
  if (!item.productVariant) return "(producto eliminado)";
  return `${item.productVariant.product.name} (${item.productVariant.name})`;
}

// Lo que hace falta para volver a agregar (addItemsToTab) exactamente el
// mismo producto que se acaba de quitar — ver "Deshacer" en cart-panel.tsx.
// null = no se puede deshacer (ej. la variante ya no existe).
export type RemovedTabItemForUndo = CreateSaleItemInput | null;

// Quitar un producto ya registrado de una cuenta abierta (antes de
// cobrar) — restaura el inventario que ya se había descontado. Solo
// mientras la cuenta sigue ABIERTA; una venta ya cobrada no se corrige
// aquí (existe VENTA_CANCELAR para eso).
export const removeTabItem = safeAction(async function removeTabItem(
  input: RemoveTabItemInput
): Promise<{ sale: ReturnType<typeof serializeSale>; removedItem: RemovedTabItemForUndo }> {
  await assertSessionEmployee(input.employeeId);
  await assertPosIdentified();
  await requirePermission(input.employeeId, input.branchId, "VENTA_REALIZAR");

  let removedItem: RemovedTabItemForUndo = null;

  const sale = await prisma.$transaction(async (tx) => {
    // Primero se toma la cuenta (como en loadOpenTab) y luego el inventario:
    // el mismo orden que agregar una ronda, cobrar o anular, para que no se
    // bloqueen entre sí ni se corrija una cuenta que otra caja ya cerró.
    const { saleId } = await tx.saleItem.findUniqueOrThrow({
      where: { id: input.saleItemId },
      select: { saleId: true },
    });
    await loadOpenTab(tx, saleId, input.branchId, input.shiftId);
    const item = await tx.saleItem.findUniqueOrThrow({
      where: { id: input.saleItemId },
      include: TAB_ITEM_VOID_INCLUDE,
    });
    const authorizedById = await authorizeTabCorrection(item, input.employeeId, input.branchId, input.authorizingPin);
    await tx.saleItemVoid.create({
      data: {
        saleId: item.saleId,
        description: voidDescription(item),
        quantity: item.quantity,
        amount: item.lineTotal,
        employeeId: input.employeeId,
        authorizedById,
      },
    });

    const reconstructed = await reconstructTabItem(tx, item);
    if (reconstructed) {
      removedItem = {
        productVariantId: reconstructed.productVariantId,
        quantity: item.quantity,
        modifierOptionIds: reconstructed.modifierOptionIds,
        extraIngredients: reconstructed.extraIngredients,
        notes: item.notes ?? undefined,
      };
      const consumption = await computeTabItemConsumption(tx, reconstructed, item.quantity);
      // Restockear todo lo que este item había consumido — delta negativo.
      const reversal = new Map([...consumption].map(([id, qty]) => [id, qty.negated()] as const));
      await applyConsumptionDelta(tx, reversal, {
        branchId: input.branchId,
        employeeId: input.employeeId,
        shiftId: input.shiftId,
        saleId: item.saleId,
      });
    }
    await deleteSaleItemChildren(tx, item.id);
    await tx.saleItem.delete({ where: { id: item.id } });

    return tx.sale.update({
      where: { id: item.saleId },
      data: { subtotal: { decrement: item.lineTotal }, total: { decrement: item.lineTotal } },
    });
  });

  revalidatePath("/pos");
  return { sale: serializeSale(sale), removedItem };
});

export type UpdateTabItemQuantityInput = {
  saleItemId: string;
  branchId: string;
  shiftId: string;
  employeeId: string;
  quantity: number;
  // Solo al reducir, pasada la ventana libre — ver authorizeTabCorrection.
  authorizingPin?: string;
};

// Ajustar la cantidad de un producto ya registrado en una cuenta
// abierta — actualiza el SaleItem existente en su lugar (misma fila,
// mismo id) en vez de quitarlo y crear uno nuevo, para que no cambie de
// posición en la lista que el cajero está revisando con el cliente
// (bug real encontrado en verificación: reordenaba la lista de forma
// confusa). Solo se ajusta el inventario por la diferencia exacta entre
// la cantidad vieja y la nueva.
export const updateTabItemQuantity = safeAction(async function updateTabItemQuantity(input: UpdateTabItemQuantityInput) {
  await assertSessionEmployee(input.employeeId);
  await assertPosIdentified();
  if (!Number.isInteger(input.quantity) || input.quantity <= 0) {
    throw new Error("La cantidad debe ser un número entero mayor a cero — para quitar el producto, usa \"Quitar\".");
  }
  if (input.quantity > MAX_LINE_QUANTITY) {
    throw new Error(`Máximo ${MAX_LINE_QUANTITY} piezas por línea.`);
  }

  await requirePermission(input.employeeId, input.branchId, "VENTA_REALIZAR");

  const sale = await prisma.$transaction(async (tx) => {
    // Primero se toma la cuenta (como en loadOpenTab) y luego el inventario:
    // el mismo orden que agregar una ronda, cobrar o anular, para que no se
    // bloqueen entre sí ni se corrija una cuenta que otra caja ya cerró.
    const { saleId } = await tx.saleItem.findUniqueOrThrow({
      where: { id: input.saleItemId },
      select: { saleId: true },
    });
    await loadOpenTab(tx, saleId, input.branchId, input.shiftId);
    const item = await tx.saleItem.findUniqueOrThrow({
      where: { id: input.saleItemId },
      include: TAB_ITEM_VOID_INCLUDE,
    });
    const reconstructed = await reconstructTabItem(tx, item);
    if (!reconstructed) {
      throw new Error("Este producto ya no existe, no se puede ajustar — quítalo.");
    }
    // Una línea de mayoreo conserva su precio por pieza (lineTotal ÷
    // cantidad), no regresa al precio normal.
    const perUnit = item.isWholesale ? item.lineTotal.div(item.quantity) : item.unitPrice;
    // Subir la cantidad es libre; bajarla es quitar piezas ya registradas.
    if (input.quantity < item.quantity) {
      const authorizedById = await authorizeTabCorrection(item, input.employeeId, input.branchId, input.authorizingPin);
      await tx.saleItemVoid.create({
        data: {
          saleId: item.saleId,
          description: voidDescription(item),
          quantity: item.quantity - input.quantity,
          amount: perUnit.mul(item.quantity - input.quantity).toDecimalPlaces(2),
          employeeId: input.employeeId,
          authorizedById,
        },
      });
    }

    const oldConsumption = await computeTabItemConsumption(tx, reconstructed, item.quantity);
    const newConsumption = await computeTabItemConsumption(tx, reconstructed, input.quantity);
    const delta = subtractConsumption(newConsumption, oldConsumption);
    await applyConsumptionDelta(tx, delta, {
      branchId: input.branchId,
      employeeId: input.employeeId,
      shiftId: input.shiftId,
      saleId: item.saleId,
    });

    const newLineTotal = perUnit.mul(input.quantity).toDecimalPlaces(2);
    const lineTotalDelta = newLineTotal.sub(item.lineTotal);

    await tx.saleItem.update({
      where: { id: item.id },
      data: { quantity: input.quantity, lineTotal: newLineTotal },
    });

    return tx.sale.update({
      where: { id: item.saleId },
      data: { subtotal: { increment: lineTotalDelta }, total: { increment: lineTotalDelta } },
    });
  });

  revalidatePath("/pos");
  return serializeSale(sale);
});

export type CancelSaleInput = {
  saleId: string;
  branchId: string;
  shiftId: string;
  employeeId: string;
  authorizingPin: string;
  reason: string;
};

// Anular una venta cobrada o una cuenta abierta del turno actual. Exige el
// PIN de alguien con VENTA_CANCELAR (como el descuento manual) y un
// motivo. Revierte exactamente lo que la venta movió:
//   - Inventario: suma los InventoryMovement que la venta generó (notas
//     "Venta <id>" de applyConsumption y "Corrección cuenta <id>" de las
//     correcciones de cuentas abiertas) y registra el movimiento inverso.
//   - Cupón de un solo uso: vuelve a quedar disponible.
//   - Lealtad: quita el sello que dio la venta.
// La venta queda CANCELADA (no se borra): reportes, corte de caja y
// lealtad ya filtran por COMPLETADA, así que deja de contar en todos.
export const cancelSale = safeAction(async function cancelSale(input: CancelSaleInput) {
  await assertSessionEmployee(input.employeeId);
  const reason = input.reason.trim();
  if (!reason) {
    throw new Error("Captura el motivo de la anulación.");
  }
  const authorizer = await findEmployeeByPin(input.authorizingPin.trim());
  if (!authorizer) {
    throw new Error("PIN de autorización incorrecto.");
  }
  await requireCancelAuthorizer(authorizer.id, input.branchId);

  await prisma.$transaction(async (tx) => {
    const sale = await tx.sale.findUnique({ where: { id: input.saleId }, include: { shift: true } });
    if (!sale || sale.branchId !== input.branchId) {
      throw new Error("La venta no existe.");
    }
    if (sale.status === "CANCELADA") {
      throw new Error("Esta venta ya estaba anulada.");
    }
    if (sale.shiftId !== input.shiftId || sale.shift.status !== "ABIERTO") {
      throw new Error("Solo se pueden anular ventas del turno abierto.");
    }
    // Una devolución ya regresó dinero e inventario de parte de la venta:
    // anularla encima lo haría dos veces.
    if ((await tx.saleReturn.count({ where: { saleId: sale.id } })) > 0) {
      throw new Error("Esta venta ya tiene devoluciones: no se puede anular. Haz la devolución de lo que falta.");
    }

    // Se reclama la anulación antes de regresar inventario y puntos: dos
    // anulaciones a la vez (o un cobro a la mitad) no la aplican doble.
    const claimed = await tx.sale.updateMany({
      where: { id: sale.id, status: sale.status },
      data: {
        status: "CANCELADA",
        cancelledAt: new Date(),
        cancelledById: authorizer.id,
        cancelReason: reason,
      },
    });
    if (claimed.count > 0) {
      await recordAudit(
        {
          action: "ventas.anular",
          actorId: authorizer.id,
          summary: `Anuló la venta ${saleFolio(sale.id)} de $${sale.total.toFixed(2)}: ${reason}`,
          entityType: "Sale",
          entityId: sale.id,
          details: { total: sale.total.toNumber(), registro: input.employeeId, estadoAnterior: sale.status },
        },
        tx
      );
    }
    if (claimed.count === 0) {
      throw new Error("La venta cambió mientras se anulaba. Vuelve a intentarlo.");
    }
    // Pedido de la tienda en línea cobrado con esta venta: queda cancelado
    // (el cliente lo ve en su página del pedido).
    await tx.onlineOrder.updateMany({
      where: { saleId: sale.id, status: "ENTREGADO" },
      data: { status: "CANCELADO", cancelReason: "Se anuló el cobro en caja", closedAt: new Date() },
    });
    // Orden de bloqueo igual que closeTab: venta → cliente → inventario.
    if (sale.customerId) await lockCustomer(tx, sale.customerId);

    const movements = await tx.inventoryMovement.groupBy({
      by: ["ingredientId", "stockLocationId", "unit"],
      where: { notes: { in: [`Venta ${sale.id}`, `Corrección cuenta ${sale.id}`] } },
      _sum: { quantity: true },
    });
    for (const movement of movements) {
      const consumed = movement._sum.quantity ?? new Prisma.Decimal(0);
      if (consumed.isZero()) continue;
      const restock = consumed.negated();
      await tx.inventoryStock.update({
        where: {
          ingredientId_stockLocationId: {
            ingredientId: movement.ingredientId,
            stockLocationId: movement.stockLocationId,
          },
        },
        data: { quantity: { increment: restock } },
      });
      await tx.inventoryMovement.create({
        data: {
          type: "VENTA",
          ingredientId: movement.ingredientId,
          stockLocationId: movement.stockLocationId,
          quantity: restock,
          unit: movement.unit,
          branchId: sale.branchId,
          employeeId: input.employeeId,
          shiftId: sale.shiftId,
          notes: `Anulación venta ${sale.id}`,
        },
      });
    }

    if (sale.discountCodeId) {
      const code = await tx.discountCode.findUnique({ where: { id: sale.discountCodeId } });
      if (code?.customerId && code.usedAt) {
        await tx.discountCode.update({ where: { id: code.id }, data: { usedAt: null } });
      }
    }

    if (sale.status === "COMPLETADA" && sale.customerId) {
      await revertSalePoints(tx, sale.id, sale.customerId);
    }
    if (sale.discountCodeId) {
      await withdrawReleasedCouponIfUnearned(tx, sale.discountCodeId);
    }
    await restoreVoucherPayments(tx, sale.id);
  });

  revalidatePath("/pos");
  revalidatePath("/caja");
});


// -----------------------------------------------------------------------
// Devoluciones y cambios (SaleReturn). Una venta cobrada sigue COMPLETADA;
// la devolución registra qué piezas regresaron, cuánto se reembolsó y cómo.
// -----------------------------------------------------------------------

// Pantalla de devolución: buscar la venta por el folio del ticket.
export const findSaleForReturn = safeAction(async function findSaleForReturn(input: {
  employeeId: string;
  folio: string;
}): Promise<SaleForReturn> {
  await assertSessionEmployee(input.employeeId);
  const { storeReturnDays } = await getBusinessSettings();
  const since = new Date(Date.now() - returnWindowMs(storeReturnDays));
  const saleId = await findSaleIdByFolio(prisma, DEFAULT_BRANCH_ID, input.folio, since);
  if (!saleId) {
    throw new Error(
      `No hay una venta con el folio ${input.folio.trim().toUpperCase()} en los últimos ${Math.max(storeReturnDays, 1)} días.`
    );
  }
  const sale = await getSaleForReturn(prisma, saleId);
  if (!sale) throw new Error("La venta no existe.");
  return sale;
});

// Saldo de un vale, para cobrarlo en el POS.
export const lookupVoucher = safeAction(async function lookupVoucher(input: { employeeId: string; code: string }) {
  await assertSessionEmployee(input.employeeId);
  const code = normalizeVoucherCode(input.code);
  const voucher = code
    ? await prisma.voucher.findUnique({ where: { code }, include: { layaway: { select: { id: true, kind: true, folio: true, status: true } } } })
    : null;
  if (!voucher) throw new Error(code ? `El vale ${code} no existe.` : "Captura el código del vale.");
  assertVoucherUsable(voucher.layaway, code);
  if (voucher.expiresAt && voucher.expiresAt < new Date()) throw new Error(`El vale ${code} ya venció.`);
  if (voucher.balance.lessThanOrEqualTo(0)) throw new Error(`El vale ${code} ya se usó completo.`);
  return { code: voucher.code, balance: voucher.balance.toNumber() };
});

// Días de cambio de Configuración (storeReturnDays, términos). 0 = solo el
// mismo día (24 h).
function returnWindowMs(days: number) {
  return Math.max(days, 1) * 24 * 60 * 60 * 1000;
}

export type CreateSaleReturnInput = {
  saleId: string;
  branchId: string;
  shiftId: string;
  employeeId: string;
  authorizingPin: string;
  reason: string;
  refundMethod: PaymentMethod;
  items: { saleItemId: string; quantity: number; restock: boolean }[];
};

// Devolución o cambio de piezas de una venta cobrada, dentro de los días de
// cambio. Exige motivo y PIN de alguien con DEVOLUCION_REALIZAR (gerente o
// administrador por omisión).
//   - Reembolso: su parte de lo cobrado (lib/return-math.ts). En efectivo
//     sale de la caja del turno abierto como RETIRO ligado; con VALE se emite
//     un vale de saldo a favor para el cambio (se cobra como forma de pago).
//   - Inventario: lo que vuelve en buen estado regresa al inventario; lo
//     dañado se registra como MERMA (el inventario no cambia: ya había salido).
//   - Si con esta devolución ya no queda nada de la venta, se quitan sus
//     puntos de lealtad y su cupón personal vuelve a quedar disponible, igual
//     que al anular.
export const createSaleReturn = safeAction(async function createSaleReturn(input: CreateSaleReturnInput) {
  await assertSessionEmployee(input.employeeId);
  const reason = (input.reason ?? "").trim();
  if (!reason) throw new Error("Captura el motivo de la devolución.");
  if (reason.length > 200) throw new Error("El motivo es muy largo (máximo 200 caracteres).");
  if (!Object.values(PaymentMethod).includes(input.refundMethod)) throw new Error("Elige cómo se regresa el dinero.");
  if (!Array.isArray(input.items)) throw new Error("Elige al menos una pieza para devolver.");
  const authorizer = await findEmployeeByPin((input.authorizingPin ?? "").trim());
  if (!authorizer) throw new Error("PIN de autorización incorrecto.");
  if (!(await hasPermission(authorizer.id, input.branchId, "DEVOLUCION_REALIZAR"))) {
    throw new Error("Ese PIN no puede autorizar devoluciones: pide el de un gerente o administrador.");
  }
  const { storeReturnDays } = await getBusinessSettings();

  const result = await prisma.$transaction(async (tx) => {
    // Una devolución a la vez por venta: dos cajas no reembolsan dos veces
    // las mismas piezas.
    await tx.$queryRaw`SELECT id FROM sales WHERE id = ${input.saleId} FOR UPDATE`;
    const sale = await tx.sale.findUnique({ where: { id: input.saleId } });
    if (!sale || sale.branchId !== input.branchId) throw new Error("La venta no existe.");
    if (sale.status !== "COMPLETADA") {
      throw new Error(sale.status === "CANCELADA" ? "La venta está anulada." : "La cuenta sigue abierta: corrígela antes de cobrar.");
    }
    if (Date.now() - sale.createdAt.getTime() > returnWindowMs(storeReturnDays)) {
      throw new Error(`Esta venta pasó los ${Math.max(storeReturnDays, 1)} días de cambio de la tienda.`);
    }
    const shift = await tx.shift.findUnique({ where: { id: input.shiftId } });
    if (!shift || shift.branchId !== input.branchId || shift.status !== "ABIERTO") {
      throw new Error("Abre un turno de caja para hacer la devolución.");
    }

    const detail = await getSaleForReturn(tx, sale.id);
    if (!detail) throw new Error("La venta no existe.");
    const blocked = input.items.find((line) => {
      const item = detail.items.find((i) => i.id === line.saleItemId);
      return line.quantity > 0 && item?.notReturnable === "SEGUNDA_MANO";
    });
    if (blocked) throw new Error("La ropa de segunda mano no tiene cambios ni devoluciones (términos de la tienda).");

    const refund = computeReturnRefund({
      saleTotal: detail.total,
      saleSubtotal: detail.subtotal,
      alreadyRefunded: detail.alreadyRefunded,
      items: detail.items,
      request: input.items,
    });
    const restockById = new Map(input.items.map((line) => [line.saleItemId, line.restock !== false]));
    const refundAmount = new Prisma.Decimal(refund.total);
    if (input.refundMethod === "VALE" && refundAmount.isZero()) {
      throw new Error("No hay dinero por regresar: no hace falta un vale.");
    }

    const saleReturn = await tx.saleReturn.create({
      data: {
        saleId: sale.id,
        branchId: sale.branchId,
        shiftId: shift.id,
        employeeId: input.employeeId,
        authorizedById: authorizer.id,
        reason,
        refundMethod: input.refundMethod,
        refundAmount,
        items: {
          create: refund.lines.map((line) => ({
            saleItemId: line.saleItemId,
            quantity: line.quantity,
            amount: line.amount,
            restock: restockById.get(line.saleItemId) ?? true,
          })),
        },
      },
    });

    if (input.refundMethod === "EFECTIVO" && refundAmount.greaterThan(0)) {
      await tx.cashMovement.create({
        data: {
          shiftId: shift.id,
          type: "RETIRO",
          amount: refundAmount,
          reason: `Devolución venta ${saleFolio(sale.id)}`,
          employeeId: input.employeeId,
          saleReturnId: saleReturn.id,
        },
      });
    }
    await recordAudit(
      {
        action: "ventas.devolucion",
        actorId: authorizer.id,
        summary: `Devolución de $${refundAmount.toFixed(2)} (${PAYMENT_METHOD_LABELS[input.refundMethod]}) de la venta ${saleFolio(sale.id)}: ${reason}`,
        entityType: "Sale",
        entityId: sale.id,
        details: {
          devolucion: saleReturn.id,
          monto: refundAmount.toNumber(),
          metodo: input.refundMethod,
          piezas: refund.lines.reduce((n, l) => n + l.quantity, 0),
          registro: input.employeeId,
        },
      },
      tx
    );
    const voucher =
      input.refundMethod === "VALE"
        ? await issueVoucher(tx, { amount: refundAmount, saleReturnId: saleReturn.id, customerId: sale.customerId })
        : null;

    // Mismo orden de bloqueo que closeTab y cancelSale: venta → cliente →
    // inventario.
    if (!refund.completesSale && sale.customerId && sale.total.greaterThan(0)) {
      // Devolución parcial: se quitan los puntos canjeables ganados en
      // proporción a lo reembolsado (lib/loyalty-wallet.ts).
      await lockCustomer(tx, sale.customerId);
      const refunded = new Prisma.Decimal(detail.alreadyRefunded).add(refundAmount);
      await deductReturnWallet(tx, sale.id, sale.customerId, refunded.div(sale.total).toNumber());
    }
    if (refund.completesSale) {
      if (sale.customerId) {
        await lockCustomer(tx, sale.customerId);
        await revertSalePoints(tx, sale.id, sale.customerId);
      }
      if (sale.discountCodeId) {
        const code = await tx.discountCode.findUnique({ where: { id: sale.discountCodeId } });
        if (code?.customerId && code.usedAt && !code.isReusable) {
          await tx.discountCode.update({ where: { id: code.id }, data: { usedAt: null } });
        }
        await withdrawReleasedCouponIfUnearned(tx, sale.discountCodeId);
      }
    }

    // Inventario: lo que consume hoy la receta de cada pieza (ver
    // computeTabItemConsumption) vuelve a entrar; si está dañado, sale de
    // nuevo como merma.
    const items = await tx.saleItem.findMany({
      where: { id: { in: refund.lines.map((l) => l.saleItemId) } },
      include: { modifiers: true },
    });
    for (const line of refund.lines) {
      const item = items.find((i) => i.id === line.saleItemId);
      if (!item) continue;
      const reconstructed = await reconstructTabItem(tx, item);
      if (!reconstructed) continue;
      const consumption = await computeTabItemConsumption(tx, reconstructed, line.quantity);
      const restock = restockById.get(line.saleItemId) ?? true;
      for (const [ingredientId, quantity] of consumption.entries()) {
        if (quantity.isZero()) continue;
        const ingredient = await tx.ingredient.findUniqueOrThrow({ where: { id: ingredientId } });
        const base = {
          ingredientId,
          stockLocationId: DEFAULT_STOCK_LOCATION_ID,
          unit: ingredient.baseUnit,
          branchId: sale.branchId,
          employeeId: input.employeeId,
          shiftId: shift.id,
          relatedSaleItemId: item.id,
        };
        await tx.inventoryMovement.create({
          data: { ...base, type: "VENTA", quantity, notes: `Devolución venta ${sale.id}` },
        });
        if (restock) {
          await tx.inventoryStock.upsert({
            where: { ingredientId_stockLocationId: { ingredientId, stockLocationId: DEFAULT_STOCK_LOCATION_ID } },
            update: { quantity: { increment: quantity } },
            create: { ingredientId, stockLocationId: DEFAULT_STOCK_LOCATION_ID, quantity },
          });
        } else {
          await tx.inventoryMovement.create({
            data: { ...base, type: "MERMA", quantity: quantity.negated(), notes: `Merma por devolución venta ${sale.id}` },
          });
        }
      }
    }

    return {
      id: saleReturn.id,
      refundAmount: refund.total,
      refundMethod: input.refundMethod,
      voucherCode: voucher?.code ?? null,
      completesSale: refund.completesSale,
    };
  });

  if (result.refundMethod === "EFECTIVO" && Number(result.refundAmount) > 0) openCashDrawerAfterCash();
  revalidatePath("/caja");
  revalidatePath(`/ventas/${input.saleId}`);
  return result;
});
