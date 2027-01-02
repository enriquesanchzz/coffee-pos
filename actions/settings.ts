"use server";

import { safeAction } from "@/lib/safe-action";
import { storedTierReward, type TierRewardKind } from "@/lib/loyalty-tier-reward";
import { budgetProblem, type LoyaltyBudget } from "@/lib/loyalty-budget-shared";
import { auditSettings } from "@/lib/audit";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { deliveryAvailable } from "@/lib/delivery-zones";
import { DEFAULT_BRANCH_ID, DEFAULT_STOCK_LOCATION_ID } from "@/lib/constants";
import { requirePasswordSession, SessionExpiredError } from "@/lib/session";
import { requirePermission } from "@/lib/permissions";
import { validateThemeSettings, type ThemeSettings } from "@/lib/theme";
import { setAppTimeZone } from "@/lib/time";
import { normalizePhoneMx, normalizeRfc, normalizeImageUrl } from "@/lib/validation";
import { DEFAULT_SETTINGS, isValidTimeZone, type ShortagePolicy, type TaxMode } from "@/lib/settings-shared";
import { Prisma, type BusinessUnit, type LoyaltyEarnMethod, type LoyaltyProgram, type PaymentMethod } from "@prisma/client";
import { parseSizeGuide, SIZE_GUIDE_MAX_ROWS, type SizeGuideRow } from "@/lib/store-sheet";
import { BUSINESS_UNITS } from "@/lib/public-business";
import { earnRuleProblem } from "@/lib/loyalty-earn";
import { REDEEM_LIMITS, redeemRuleProblem, type RedeemConfig } from "@/lib/loyalty-redeem-shared";
import { activePrograms, loadLoyaltyConfig, lockLoyaltyConfig, syncAllPermanentDiscounts } from "@/lib/loyalty-points";
import { issueDueBirthdayCoupons } from "@/lib/birthdays";
import { isValidRoundingStep } from "@/lib/price-rounding";
import { parseLaunchAt } from "@/lib/store-launch";
import { normalizeSocial } from "@/lib/social-links";

// Configuración global simple (hoy solo el % de food cost objetivo) —
// exclusiva de Administración, mismo patrón que actions/employees.ts:
// sesión de contraseña (no PIN), el actor sale siempre de la sesión del
// servidor.
export const updateTargetFoodCostPercent = safeAction(auditSettings("Costos", async function updateTargetFoodCostPercent(percent: number) {
  const actor = await requirePasswordSession();
  if (!actor) {
    throw new SessionExpiredError("Necesitas iniciar sesión de Administración para hacer esto.", "/administracion/login?error=sesion");
  }
  await requirePermission(actor.id, DEFAULT_BRANCH_ID, "CONFIGURACION_SISTEMA_GESTIONAR");

  if (!(percent > 0) || percent > 100) {
    throw new Error("El % de food cost objetivo debe ser mayor que 0 y hasta 100.");
  }

  await prisma.branch.update({
    where: { id: DEFAULT_BRANCH_ID },
    data: { targetFoodCostPercent: percent },
  });

  revalidatePath("/configuracion/costos");
  revalidatePath("/productos");
}));

// Redondeo de precios calculados (leches y extras del POS): $1 o $0.50.
export const updatePriceRoundingStep = safeAction(auditSettings("Costos", async function updatePriceRoundingStep(step: number) {
  const actor = await requirePasswordSession();
  if (!actor) {
    throw new SessionExpiredError("Necesitas iniciar sesión de Administración para hacer esto.", "/administracion/login?error=sesion");
  }
  await requirePermission(actor.id, DEFAULT_BRANCH_ID, "CONFIGURACION_SISTEMA_GESTIONAR");
  if (!isValidRoundingStep(step)) throw new Error("El redondeo debe ser de $1 o de $0.50.");
  await prisma.branch.update({ where: { id: DEFAULT_BRANCH_ID }, data: { priceRoundingStep: step } });
  revalidatePath("/configuracion/costos");
  revalidatePath("/pos");
}));

// Apariencia global (tema, acento, tipografía, tamaño de letra) — mismo
// patrón/permiso que updateTargetFoodCostPercent. Afecta app/layout.tsx,
// que envuelve toda la app, así que revalida desde la raíz.
export const updateAppearanceSettings = safeAction(auditSettings("Apariencia", async function updateAppearanceSettings(input: {
  mode: string;
  color: string;
  backgroundColor?: string | null;
  fontFamily: string;
  fontSize: string;
}): Promise<ThemeSettings> {
  const actor = await requirePasswordSession();
  if (!actor) {
    throw new SessionExpiredError("Necesitas iniciar sesión de Administración para hacer esto.", "/administracion/login?error=sesion");
  }
  await requirePermission(actor.id, DEFAULT_BRANCH_ID, "CONFIGURACION_SISTEMA_GESTIONAR");

  const settings = validateThemeSettings(input);

  await prisma.branch.update({
    where: { id: DEFAULT_BRANCH_ID },
    data: {
      themeMode: settings.mode,
      themeColor: settings.color,
      themeBackgroundColor: settings.backgroundColor,
      themeFontFamily: settings.fontFamily,
      themeFontSize: settings.fontSize,
    },
  });

  revalidatePath("/", "layout");

  return settings;
}));

// =========================================================================
// Secciones de Configuración (lib/navigation.ts CONFIGURACION_SECTIONS).
// Todas: sesión de Administración + CONFIGURACION_SISTEMA_GESTIONAR, y el
// servidor vuelve a validar cada valor (el formulario solo ayuda).
// =========================================================================

async function requireConfigActor() {
  const actor = await requirePasswordSession();
  if (!actor) {
    throw new SessionExpiredError("Necesitas iniciar sesión de Administración para hacer esto.", "/administracion/login?error=sesion");
  }
  await requirePermission(actor.id, DEFAULT_BRANCH_ID, "CONFIGURACION_SISTEMA_GESTIONAR");
  return actor;
}

function wholeNumber(value: number, label: string, min: number, max: number) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${label} debe ser un número entero entre ${min} y ${max}.`);
  }
  return value;
}

function money(value: number, label: string, max: number) {
  if (!Number.isFinite(value) || value < 0 || value > max) {
    throw new Error(`${label} debe estar entre $0 y $${max.toLocaleString("es-MX")}.`);
  }
  return Math.round(value * 100) / 100;
}

// Lista de enteros positivos sin repetir, ordenada (propinas, billetes).
function positiveIntList(values: number[], label: string, max: number, maxItems: number) {
  const list = [...new Set(values)].sort((a, b) => a - b);
  if (list.length > maxItems) throw new Error(`${label}: máximo ${maxItems} valores.`);
  for (const v of list) wholeNumber(v, label, 1, max);
  return list;
}

export const updateBusinessInfo = safeAction(auditSettings("Negocio", async function updateBusinessInfo(input: {
  businessName: string;
  phone: string;
  address: string;
  timeZone: string;
}) {
  await requireConfigActor();
  const businessName = input.businessName.trim();
  if (!businessName) throw new Error("El nombre del negocio es obligatorio.");
  if (businessName.length > 60) throw new Error("El nombre del negocio puede tener hasta 60 caracteres.");
  const address = input.address.trim();
  if (address.length > 200) throw new Error("La dirección puede tener hasta 200 caracteres.");
  if (!isValidTimeZone(input.timeZone)) throw new Error("Zona horaria inválida.");

  await prisma.branch.update({
    where: { id: DEFAULT_BRANCH_ID },
    data: {
      businessName,
      phone: normalizePhoneMx(input.phone),
      address: address || null,
      timeZone: input.timeZone,
    },
  });
  setAppTimeZone(input.timeZone);
  // Nombre (título, menú, logins) y zona horaria afectan toda la app.
  revalidatePath("/", "layout");
}));

// Lo que aparece impreso en el ticket (lib/receipt.ts) además de
// businessName/phone/address, que ya se configuran en Negocio: datos
// fiscales, logo, wifi del local y un mensaje promocional.
export const updateTicketSettings = safeAction(auditSettings("Ticket", async function updateTicketSettings(input: {
  razonSocial: string;
  rfc: string;
  logoUrl: string;
  ticketFooterMessage: string;
  ticketPromoMessage: string;
  wifiNetwork: string;
  wifiPassword: string;
}) {
  await requireConfigActor();

  const razonSocial = input.razonSocial.trim();
  if (razonSocial.length > 120) throw new Error("La razón social puede tener hasta 120 caracteres.");
  const rfc = normalizeRfc(input.rfc);
  const logoUrl = normalizeImageUrl(input.logoUrl);
  const ticketFooterMessage = input.ticketFooterMessage.trim();
  if (ticketFooterMessage.length > 120) throw new Error("La frase del pie puede tener hasta 120 caracteres.");
  const ticketPromoMessage = input.ticketPromoMessage.trim();
  if (ticketPromoMessage.length > 160) throw new Error("El mensaje promocional puede tener hasta 160 caracteres.");
  const wifiNetwork = input.wifiNetwork.trim();
  if (wifiNetwork.length > 60) throw new Error("El nombre de la red puede tener hasta 60 caracteres.");
  const wifiPassword = input.wifiPassword.trim();
  if (wifiPassword.length > 60) throw new Error("La contraseña del wifi puede tener hasta 60 caracteres.");

  await prisma.branch.update({
    where: { id: DEFAULT_BRANCH_ID },
    data: {
      razonSocial: razonSocial || null,
      rfc,
      logoUrl,
      ticketFooterMessage: ticketFooterMessage || null,
      ticketPromoMessage: ticketPromoMessage || null,
      wifiNetwork: wifiNetwork || null,
      wifiPassword: wifiPassword || null,
    },
  });

  revalidatePath("/configuracion/ticket");
}));

const PAYMENT_METHODS: PaymentMethod[] = ["EFECTIVO", "TARJETA", "TRANSFERENCIA"];

export const updatePaymentSettings = safeAction(auditSettings("Formas de pago", async function updatePaymentSettings(input: {
  tipPercents: number[];
  highTipThresholdPercent: number;
  paymentMethods: PaymentMethod[];
}) {
  await requireConfigActor();
  const paymentMethods = PAYMENT_METHODS.filter((m) => input.paymentMethods.includes(m));
  if (paymentMethods.length === 0) throw new Error("Activa al menos un método de pago.");

  await prisma.branch.update({
    where: { id: DEFAULT_BRANCH_ID },
    data: {
      tipPercents: positiveIntList(input.tipPercents, "Las propinas sugeridas", 100, 6),
      highTipThresholdPercent: wholeNumber(input.highTipThresholdPercent, "El umbral de propina alta", 1, 1000),
      paymentMethods,
    },
  });
  revalidatePath("/", "layout");
}));

export const updateShiftSettings = safeAction(auditSettings("Caja", async function updateShiftSettings(input: {
  shiftChangeHour: number;
  shiftWarnHours?: number;
  layawayDays?: number;
  defaultOpeningCash: number;
  cashDifferenceTolerance: number;
}) {
  await requireConfigActor();
  await prisma.branch.update({
    where: { id: DEFAULT_BRANCH_ID },
    data: {
      shiftChangeHour: wholeNumber(input.shiftChangeHour, "La hora de cambio de turno", 1, 23),
      ...(input.shiftWarnHours === undefined
        ? {}
        : { shiftWarnHours: wholeNumber(input.shiftWarnHours, "Las horas para avisar del turno abierto", 4, 168) }),
      ...(input.layawayDays === undefined ? {} : { layawayDays: wholeNumber(input.layawayDays, "El plazo de los apartados", 1, 365) }),
      defaultOpeningCash: money(input.defaultOpeningCash, "El fondo de caja sugerido", 100_000),
      cashDifferenceTolerance: money(input.cashDifferenceTolerance, "La tolerancia del corte", 1_000),
    },
  });
  revalidatePath("/", "layout");
}));

export const updateLoyaltySettings = safeAction(auditSettings("Lealtad", async function updateLoyaltySettings(input: {
  loyaltyMode: string;
  loyaltyEarnMethodCafe: string;
  loyaltyEarnValueCafe: number;
  loyaltyEarnMethodPetShop: string;
  loyaltyEarnValuePetShop: number;
  loyaltyResetAtTopLevel: boolean;
  welcomeCouponPercent: number;
  welcomeCouponValidDays: number | null;
  // Bienvenida en pesos (manda sobre el %); omitidos = sin cambio.
  welcomeCouponAmount?: number;
  welcomeCouponMinPurchase?: number;
}) {
  await requireConfigActor();
  const welcomeAmount =
    input.welcomeCouponAmount === undefined ? undefined : money(input.welcomeCouponAmount, "El cupón de bienvenida", 10_000);
  const welcomeMin =
    input.welcomeCouponMinPurchase === undefined
      ? undefined
      : money(input.welcomeCouponMinPurchase, "La compra mínima del cupón de bienvenida", 100_000);
  if (welcomeAmount !== undefined && welcomeMin !== undefined && welcomeAmount > 0 && welcomeMin > 0 && welcomeAmount >= welcomeMin) {
    throw new Error("La compra mínima del cupón de bienvenida debe ser mayor que el cupón.");
  }
  if (input.loyaltyMode !== "SEPARADO" && input.loyaltyMode !== "GLOBAL") {
    throw new Error("Elige cómo se acumulan los puntos.");
  }
  const loyaltyMode = input.loyaltyMode;
  const cafe = { method: input.loyaltyEarnMethodCafe, value: input.loyaltyEarnValueCafe };
  const pet = { method: input.loyaltyEarnMethodPetShop, value: input.loyaltyEarnValuePetShop };
  const problem = earnRuleProblem(cafe, "Cafetería") ?? earnRuleProblem(pet, "Pet Shop");
  if (problem) throw new Error(problem);
  await saveLoyaltyChange((tx) => tx.branch.update({
    where: { id: DEFAULT_BRANCH_ID },
    data: {
      loyaltyMode,
      loyaltyEarnMethodCafe: cafe.method as LoyaltyEarnMethod,
      loyaltyEarnValueCafe: Math.round(cafe.value * 100) / 100,
      loyaltyEarnMethodPetShop: pet.method as LoyaltyEarnMethod,
      loyaltyEarnValuePetShop: Math.round(pet.value * 100) / 100,
      loyaltyResetAtTopLevel: Boolean(input.loyaltyResetAtTopLevel),
      welcomeCouponPercent: wholeNumber(input.welcomeCouponPercent, "El cupón de bienvenida", 0, 100),
      welcomeCouponValidDays:
        input.welcomeCouponValidDays === null
          ? null
          : wholeNumber(input.welcomeCouponValidDays, "La vigencia del cupón (días)", 1, 3650),
      ...(welcomeAmount !== undefined ? { welcomeCouponAmount: welcomeAmount } : {}),
      ...(welcomeMin !== undefined ? { welcomeCouponMinPurchase: welcomeMin } : {}),
    },
  }));
  revalidatePath("/", "layout");
}));

function redeemData(config: RedeemConfig, validDays: number) {
  if (!Number.isFinite(config.pointValue) || config.pointValue < REDEEM_LIMITS.pointValue.min || config.pointValue > REDEEM_LIMITS.pointValue.max) {
    throw new Error(`El valor del punto debe estar entre $${REDEEM_LIMITS.pointValue.min} y $${REDEEM_LIMITS.pointValue.max}.`);
  }
  const problem = redeemRuleProblem(config.rules.CAFE, "Cafetería") ?? redeemRuleProblem(config.rules.PET_SHOP, "Pet Shop");
  if (problem) throw new Error(problem);
  const money = (n: number) => Math.round(n * 100) / 100;
  return {
    loyaltyPointValue: money(config.pointValue),
    loyaltyPointsValidDays: wholeNumber(validDays, "La vida de los puntos (días)", 0, 3650),
    loyaltyRedeemEnabledCafe: Boolean(config.rules.CAFE.enabled),
    loyaltyRedeemMinCafe: money(config.rules.CAFE.minPurchase),
    loyaltyRedeemPercentCafe: config.rules.CAFE.maxPercent,
    loyaltyRedeemMaxCafe: money(config.rules.CAFE.maxAmount),
    loyaltyRedeemEnabledPetShop: Boolean(config.rules.PET_SHOP.enabled),
    loyaltyRedeemMinPetShop: money(config.rules.PET_SHOP.minPurchase),
    loyaltyRedeemPercentPetShop: config.rules.PET_SHOP.maxPercent,
    loyaltyRedeemMaxPetShop: money(config.rules.PET_SHOP.maxAmount),
  };
}

// Canje de puntos (Lealtad → Canje de puntos). Aplica a los cobros
// siguientes; los saldos no cambian.
export const updateRedeemSettings = safeAction(auditSettings("Canje de puntos", async function updateRedeemSettings(input: RedeemConfig & { validDays: number }) {
  await requireConfigActor();
  await prisma.branch.update({ where: { id: DEFAULT_BRANCH_ID }, data: redeemData(input, input.validDays) });
  revalidatePath("/", "layout");
}));

// Presupuesto de recompensas (% de las ventas): solo indicador del reporte
// de lealtad, no cambia qué se entrega.
function budgetData(budget: LoyaltyBudget) {
  const problem = budgetProblem(budget);
  if (problem) throw new Error(problem);
  const pct = (n: number) => Math.round(n * 100) / 100;
  return {
    loyaltyBudgetPointsPercent: pct(budget.pointsPercent),
    loyaltyBudgetWelcomePercent: pct(budget.welcomePercent),
    loyaltyBudgetRewardsPercent: pct(budget.rewardsPercent),
  };
}

export const updateLoyaltyBudget = safeAction(auditSettings("Presupuesto de lealtad", async function updateLoyaltyBudget(input: LoyaltyBudget) {
  await requireConfigActor();
  await prisma.branch.update({ where: { id: DEFAULT_BRANCH_ID }, data: budgetData(input) });
  revalidatePath("/", "layout");
}));

// Exclusiones del programa de puntos: % de puntos de una categoría o de un
// producto (null = normal / como su categoría, 0 = excluido, 50 = mitad).
// Aplica a los cobros siguientes.
export const setLoyaltyEarnPercent = safeAction(auditSettings("Puntos por producto", async function setLoyaltyEarnPercent(input: {
  kind: "CATEGORIA" | "PRODUCTO";
  id: string;
  percent: number | null;
}) {
  await requireConfigActor();
  const percent = input.percent === null ? null : wholeNumber(input.percent, "El porcentaje de puntos", 0, 100);
  if (input.kind === "CATEGORIA") {
    await prisma.productCategory.update({ where: { id: input.id }, data: { loyaltyEarnPercent: percent } });
  } else if (input.kind === "PRODUCTO") {
    await prisma.product.update({ where: { id: input.id }, data: { loyaltyEarnPercent: percent } });
  } else {
    throw new Error("Elige una categoría o un producto.");
  }
  // También la tienda, el registro y la tarjeta.
  revalidatePath("/", "layout");
}));

// Cupones de cumpleaños (lib/birthdays.ts). No tocan puntos ni niveles, así
// que no pasan por saveLoyaltyChange. Al activarlos se entregan de una vez
// los de quien esté festejando hoy (dentro de la vigencia).
export const updateBirthdaySettings = safeAction(auditSettings("Cumpleaños", async function updateBirthdaySettings(input: {
  birthdayCustomerPercent: number;
  birthdayPetPercent: number;
  birthdayCouponValidDays: number;
  birthdayLeadDays: number;
  // Tope en pesos (null = sin tope; omitido = sin cambio).
  birthdayCustomerMaxDiscount?: number | null;
  birthdayPetMaxDiscount?: number | null;
}) {
  await requireConfigActor();
  const cap = (value: number | null | undefined, label: string) =>
    value === undefined ? undefined : value === null ? null : money(value, label, 10_000) || null;
  const customerCap = cap(input.birthdayCustomerMaxDiscount, "El tope del cupón de cumpleaños del cliente");
  const petCap = cap(input.birthdayPetMaxDiscount, "El tope del cupón de cumpleaños de la mascota");
  await prisma.branch.update({
    where: { id: DEFAULT_BRANCH_ID },
    data: {
      birthdayCustomerPercent: wholeNumber(input.birthdayCustomerPercent, "El cupón de cumpleaños del cliente", 0, 100),
      birthdayPetPercent: wholeNumber(input.birthdayPetPercent, "El cupón de cumpleaños de la mascota", 0, 100),
      birthdayCouponValidDays: wholeNumber(input.birthdayCouponValidDays, "La vigencia del cupón de cumpleaños (días)", 1, 60),
      birthdayLeadDays: wholeNumber(input.birthdayLeadDays, "Los días de anticipación de la fecha", 0, 365),
      ...(customerCap !== undefined ? { birthdayCustomerMaxDiscount: customerCap } : {}),
      ...(petCap !== undefined ? { birthdayPetMaxDiscount: petCap } : {}),
    },
  });
  // Si falla, los ajustes ya quedaron guardados y la revisión de cada hora
  // los entrega (instrumentation.ts).
  await issueDueBirthdayCoupons().catch((err) => console.error("[cumpleaños]", err));
  revalidatePath("/", "layout");
}));

// Recordatorios por WhatsApp (lib/reminders.ts). Un mensaje igual al de
// por defecto se guarda como null, para que siga al default si cambia.
export const updateReminderSettings = safeAction(auditSettings("Recordatorios", async function updateReminderSettings(input: {
  reminderCafeDays: number;
  reminderCafeMessage: string;
  reminderPetShopDays: number;
  reminderPetShopMessage: string;
  reminderPersonalCadence?: boolean;
}) {
  await requireConfigActor();
  await prisma.branch.update({
    where: { id: DEFAULT_BRANCH_ID },
    data: {
      reminderCafeDays: wholeNumber(input.reminderCafeDays, "Los días sin venir (Cafetería)", 0, 365),
      reminderCafeMessage: reminderMessage(input.reminderCafeMessage, DEFAULT_SETTINGS.reminderCafeMessage, "Cafetería"),
      reminderPetShopDays: wholeNumber(input.reminderPetShopDays, "Los días después de la compra (Pet Shop)", 0, 365),
      reminderPetShopMessage: reminderMessage(
        input.reminderPetShopMessage,
        DEFAULT_SETTINGS.reminderPetShopMessage,
        "Pet Shop"
      ),
      ...(typeof input.reminderPersonalCadence === "boolean" ? { reminderPersonalCadence: input.reminderPersonalCadence } : {}),
    },
  });
  revalidatePath("/", "layout");
}));

function reminderMessage(value: string, fallback: string, label: string) {
  const text = value.trim();
  if (!text) throw new Error(`Escribe el mensaje de recordatorio de ${label}.`);
  if (text.length > 500) throw new Error(`El mensaje de recordatorio de ${label} es muy largo (máximo 500 caracteres).`);
  return text === fallback ? null : text;
}

// Todo cambio a los ajustes o niveles de lealtad pasa por aquí: valida la
// combinación resultante y pone al día los descuentos permanentes de todos
// los clientes, en la misma transacción.
async function saveLoyaltyChange(change: (tx: Prisma.TransactionClient) => Promise<unknown>) {
  await prisma.$transaction(
    async (tx) => {
      await lockLoyaltyConfig(tx, "exclusive");
      await change(tx);
      const [config, tiers] = await Promise.all([
        loadLoyaltyConfig(tx),
        tx.loyaltyTier.findMany({ orderBy: { pointsRequired: "asc" } }),
      ]);
      if (config.resetAtTopLevel) {
        for (const program of activePrograms(config.mode)) {
          const programTiers = tiers.filter((t) => t.program === program);
          const topPoints = programTiers.at(-1)?.pointsRequired;
          const top = programTiers.find((t) => t.pointsRequired === topPoints && t.rewardType === "DESCUENTO_PERMANENTE");
          if (top) {
            throw new Error(
              `Con "Reiniciar al llegar al último nivel", el nivel más alto (${top.name}) no puede ser un descuento permanente: se perdería al momento de ganarlo. Cambia su recompensa o desactiva el reinicio.`
            );
          }
        }
      }
      await syncAllPermanentDiscounts(tx);
    },
    { timeout: 60_000 }
  );
}

// Niveles de lealtad por programa (Cafetería / Pet Shop / Global): puntos
// para alcanzarlo y la recompensa que entrega (ver lib/loyalty-points.ts).
export const saveLoyaltyTier = safeAction(async function saveLoyaltyTier(input: {
  id?: string;
  program: string;
  name: string;
  pointsRequired: number;
  benefits: string;
  rewardType: string;
  rewardPercent: number | null;
  // Cupón de importe fijo (rewardType "CUPON_MONTO").
  rewardAmount?: number | null;
  rewardVariantId: string | null;
  rewardValidDays: number | null;
}) {
  await requireConfigActor();
  const program = input.program as LoyaltyProgram;
  if (!["CAFE", "PET_SHOP", "GLOBAL"].includes(program)) throw new Error("Programa de lealtad inválido.");
  const kind = input.rewardType as TierRewardKind;
  if (!["NINGUNA", "CUPON_PORCENTAJE", "CUPON_MONTO", "PRODUCTO_GRATIS", "DESCUENTO_PERMANENTE"].includes(kind)) {
    throw new Error("Elige qué recompensa da el nivel.");
  }
  const rewardType = storedTierReward(kind);
  const rewardAmount = kind === "CUPON_MONTO" ? money(input.rewardAmount ?? NaN, "El cupón del nivel", 10_000) : null;
  if (kind === "CUPON_MONTO" && !rewardAmount) throw new Error("El cupón del nivel debe ser de al menos $1.");
  const name = input.name.trim();
  if (!name) throw new Error("El nombre del nivel es obligatorio.");
  if (name.length > 40) throw new Error("El nombre del nivel puede tener hasta 40 caracteres.");
  // Un nivel con recompensa pide al menos 1 punto: con 0 (o el campo vacío)
  // se le regalaría a cualquiera en su siguiente compra.
  const pointsRequired = wholeNumber(
    input.pointsRequired,
    "Los puntos para alcanzar el nivel",
    rewardType === "NINGUNA" ? 0 : 1,
    10_000_000
  );
  const benefits = input.benefits.trim();
  if (benefits.length > 200) throw new Error("Los beneficios pueden tener hasta 200 caracteres.");

  const needsPercent = kind === "CUPON_PORCENTAJE" || kind === "DESCUENTO_PERMANENTE";
  const rewardPercent = needsPercent ? wholeNumber(input.rewardPercent ?? NaN, "El % de descuento", 1, 100) : null;
  let rewardVariantId: string | null = null;
  if (rewardType === "PRODUCTO_GRATIS") {
    if (!input.rewardVariantId) throw new Error("Elige qué producto se regala.");
    const variant = await prisma.productVariant.findUnique({
      where: { id: input.rewardVariantId },
      include: { product: { select: { isActive: true } } },
    });
    if (!variant) throw new Error("Ese producto ya no existe.");
    if (!variant.isActive || !variant.product.isActive) throw new Error("Ese producto está inactivo: no se puede regalar.");
    rewardVariantId = variant.id;
  }
  const isOneTime = rewardType === "CUPON_PORCENTAJE" || rewardType === "PRODUCTO_GRATIS";
  const rewardValidDays =
    isOneTime && input.rewardValidDays !== null ? wholeNumber(input.rewardValidDays, "La vigencia del cupón (días)", 1, 3650) : null;

  const duplicate = await prisma.loyaltyTier.findFirst({
    where: { program, name: { equals: name, mode: "insensitive" }, ...(input.id ? { id: { not: input.id } } : {}) },
  });
  if (duplicate) throw new Error(`Ya existe un nivel llamado ${duplicate.name} en este programa.`);

  const data = {
    program,
    name,
    pointsRequired,
    benefits: benefits || null,
    rewardType,
    rewardPercent,
    rewardAmount,
    rewardVariantId,
    rewardValidDays,
  };
  const { id } = input;
  await saveLoyaltyChange((tx) =>
    id ? tx.loyaltyTier.update({ where: { id }, data }) : tx.loyaltyTier.create({ data })
  );
  // También la tienda, el registro y la tarjeta.
  revalidatePath("/", "layout");
});

// Borrar un nivel: el nivel de cada cliente se calcula al vuelo con los
// que queden. Los cupones de un uso ya entregados se respetan; el descuento
// permanente baja al del nivel que le quede al cliente, o se desactiva.
export const deleteLoyaltyTier = safeAction(async function deleteLoyaltyTier(id: string) {
  await requireConfigActor();
  await saveLoyaltyChange(async (tx) => {
    await tx.loyaltyCard.updateMany({ where: { tierId: id }, data: { tierId: null } });
    await tx.loyaltyTier.delete({ where: { id } });
  });
  // También la tienda, el registro y la tarjeta.
  revalidatePath("/", "layout");
});

export const updateDiscountSettings = safeAction(auditSettings("Descuentos", async function updateDiscountSettings(input: {
  maxManualDiscountPercent: number | null;
}) {
  await requireConfigActor();
  await prisma.branch.update({
    where: { id: DEFAULT_BRANCH_ID },
    data: {
      maxManualDiscountPercent:
        input.maxManualDiscountPercent === null
          ? null
          : wholeNumber(input.maxManualDiscountPercent, "El tope del descuento manual", 1, 100),
    },
  });
  revalidatePath("/", "layout");
}));

const SHORTAGE_POLICIES: ShortagePolicy[] = ["CONFIRMAR", "GERENTE", "BLOQUEAR"];

export const updateInventorySettings = safeAction(auditSettings("Inventario", async function updateInventorySettings(input: {
  shortagePolicy: ShortagePolicy;
}) {
  await requireConfigActor();
  if (!SHORTAGE_POLICIES.includes(input.shortagePolicy)) throw new Error("Opción inválida.");
  await prisma.branch.update({ where: { id: DEFAULT_BRANCH_ID }, data: { shortagePolicy: input.shortagePolicy } });
  revalidatePath("/", "layout");
}));

// Mínimos de stock por insumo (ReorderPoint de la ubicación de la
// sucursal): debajo de este valor el insumo se marca "stock bajo" en
// Inventario y en el Dashboard. null = sin mínimo (solo se avisa en 0).
export const updateReorderThresholds = safeAction(async function updateReorderThresholds(
  rows: { ingredientId: string; threshold: number | null }[]
) {
  await requireConfigActor();
  const ingredients = await prisma.ingredient.findMany({
    where: { id: { in: rows.map((r) => r.ingredientId) } },
    select: { id: true, name: true, baseUnit: true },
  });
  const byId = new Map(ingredients.map((i) => [i.id, i]));

  await prisma.$transaction(async (tx) => {
    for (const row of rows) {
      const ingredient = byId.get(row.ingredientId);
      if (!ingredient) continue;
      const where = {
        ingredientId_stockLocationId: { ingredientId: ingredient.id, stockLocationId: DEFAULT_STOCK_LOCATION_ID },
      };
      if (row.threshold === null) {
        await tx.reorderPoint.deleteMany({
          where: { ingredientId: ingredient.id, stockLocationId: DEFAULT_STOCK_LOCATION_ID },
        });
        continue;
      }
      if (!Number.isFinite(row.threshold) || row.threshold < 0 || row.threshold > 1_000_000) {
        throw new Error(`${ingredient.name}: el mínimo debe ser un número entre 0 y 1,000,000.`);
      }
      await tx.reorderPoint.upsert({
        where,
        update: { manualThreshold: row.threshold, unit: ingredient.baseUnit },
        create: {
          ingredientId: ingredient.id,
          stockLocationId: DEFAULT_STOCK_LOCATION_ID,
          manualThreshold: row.threshold,
          unit: ingredient.baseUnit,
        },
      });
    }
  });
  revalidatePath("/inventario/ajustes");
  revalidatePath("/inventario");
  revalidatePath("/administracion");
});

export const updateSecuritySettings = safeAction(auditSettings("Seguridad", async function updateSecuritySettings(input: {
  pinMaxAttempts: number;
  pinLockMinutes: number;
  sessionHours: number;
  requirePinPerSale?: boolean;
  requireAdminMfa?: boolean;
}) {
  const actor = await requireConfigActor();
  // Encenderla sin tenerla activada dejaría a quien la enciende fuera de
  // Administración hasta activarla: se pide activarla primero.
  if (input.requireAdminMfa === true && !actor.totpEnabledAt) {
    throw new Error("Activa primero tu propia verificación en dos pasos en Ajustes → Mi cuenta.");
  }
  await prisma.branch.update({
    where: { id: DEFAULT_BRANCH_ID },
    data: {
      pinMaxAttempts: wholeNumber(input.pinMaxAttempts, "Los intentos de PIN", 3, 20),
      pinLockMinutes: wholeNumber(input.pinLockMinutes, "Los minutos de bloqueo", 1, 120),
      sessionHours: wholeNumber(input.sessionHours, "La duración de la sesión", 1, 24),
      ...(typeof input.requirePinPerSale === "boolean" ? { requirePinPerSale: input.requirePinPerSale } : {}),
      ...(typeof input.requireAdminMfa === "boolean" ? { requireAdminMfa: input.requireAdminMfa } : {}),
    },
  });
  revalidatePath("/", "layout");
}));

const TAX_MODES: TaxMode[] = ["NINGUNO", "INCLUIDO"];

export const updateTaxSettings = safeAction(auditSettings("Impuestos", async function updateTaxSettings(input: {
  taxMode: TaxMode;
  taxRatePercent: number;
}) {
  await requireConfigActor();
  if (!TAX_MODES.includes(input.taxMode)) throw new Error("Opción de impuestos inválida.");
  if (!Number.isFinite(input.taxRatePercent) || input.taxRatePercent < 0 || input.taxRatePercent > 50) {
    throw new Error("La tasa de IVA debe estar entre 0% y 50%.");
  }
  await prisma.branch.update({
    where: { id: DEFAULT_BRANCH_ID },
    data: { taxMode: input.taxMode, taxRatePercent: Math.round(input.taxRatePercent * 100) / 100 },
  });
  revalidatePath("/", "layout");
}));

// Restaura una sección a los valores originales (los @default del schema).
export const resetSettingsSection = safeAction(auditSettings("Restablecer sección", async function resetSettingsSection(
  section: "cobro" | "caja" | "lealtad" | "canje" | "presupuesto" | "cumpleanos" | "recordatorios" | "descuentos" | "inventario" | "seguridad" | "impuestos"
) {
  await requireConfigActor();
  const d = DEFAULT_SETTINGS;
  const data = {
    cobro: {
      tipPercents: d.tipPercents,
      highTipThresholdPercent: d.highTipThresholdPercent,
      paymentMethods: d.paymentMethods,
    },
    caja: {
      shiftChangeHour: d.shiftChangeHour,
      shiftWarnHours: d.shiftWarnHours,
      layawayDays: d.layawayDays,
      defaultOpeningCash: d.defaultOpeningCash,
      cashDifferenceTolerance: d.cashDifferenceTolerance,
    },
    lealtad: {
      loyaltyMode: d.loyaltyMode,
      loyaltyEarnMethodCafe: d.loyaltyEarnMethodCafe,
      loyaltyEarnValueCafe: d.loyaltyEarnValueCafe,
      loyaltyEarnMethodPetShop: d.loyaltyEarnMethodPetShop,
      loyaltyEarnValuePetShop: d.loyaltyEarnValuePetShop,
      loyaltyResetAtTopLevel: d.loyaltyResetAtTopLevel,
      welcomeCouponPercent: d.welcomeCouponPercent,
      welcomeCouponValidDays: d.welcomeCouponValidDays,
      welcomeCouponAmount: d.welcomeCouponAmount,
      welcomeCouponMinPurchase: d.welcomeCouponMinPurchase,
    },
    canje: redeemData(d.loyaltyRedeem, d.loyaltyPointsValidDays),
    presupuesto: budgetData(d.loyaltyBudget),
    cumpleanos: {
      birthdayCustomerPercent: d.birthdayCustomerPercent,
      birthdayPetPercent: d.birthdayPetPercent,
      birthdayCouponValidDays: d.birthdayCouponValidDays,
      birthdayLeadDays: d.birthdayLeadDays,
      birthdayCustomerMaxDiscount: d.birthdayCustomerMaxDiscount,
      birthdayPetMaxDiscount: d.birthdayPetMaxDiscount,
    },
    recordatorios: {
      reminderCafeDays: d.reminderCafeDays,
      reminderCafeMessage: null,
      reminderPetShopDays: d.reminderPetShopDays,
      reminderPersonalCadence: d.reminderPersonalCadence,
      reminderPetShopMessage: null,
    },
    descuentos: { maxManualDiscountPercent: d.maxManualDiscountPercent },
    inventario: { shortagePolicy: d.shortagePolicy },
    seguridad: {
      pinMaxAttempts: d.pinMaxAttempts,
      pinLockMinutes: d.pinLockMinutes,
      sessionHours: d.sessionHours,
      requirePinPerSale: d.requirePinPerSale,
      requireAdminMfa: d.requireAdminMfa,
    },
    impuestos: { taxMode: d.taxMode, taxRatePercent: d.taxRatePercent },
  }[section];
  if (section === "lealtad") {
    await saveLoyaltyChange((tx) => tx.branch.update({ where: { id: DEFAULT_BRANCH_ID }, data }));
  } else {
    await prisma.branch.update({ where: { id: DEFAULT_BRANCH_ID }, data });
  }
  revalidatePath("/", "layout");
}));

// Sitio público (patadeperro.club): nombre y logo que ven los clientes en
// el registro y en su tarjeta, y si el registro en línea está abierto.
export const updatePublicSiteSettings = safeAction(auditSettings("Sitio público", async function updatePublicSiteSettings(input: {
  publicSiteName: string;
  publicLogoUrl: string;
  publicFullAddress: string;
  publicShowAddress?: boolean;
  publicEmail: string;
  // Usuario o link (lib/social-links.ts).
  publicInstagram: string;
  publicFacebook: string;
  publicTiktok: string;
  publicHours: string;
  publicCity: string;
  publicHoursDays: number[];
  publicHoursOpen: string;
  publicHoursClose: string;
  webSignupEnabled: boolean;
  publicBusinessUnits: BusinessUnit[];
}) {
  await requireConfigActor();
  const publicSiteName = input.publicSiteName.trim();
  if (!publicSiteName) throw new Error("El nombre del sitio es obligatorio.");
  if (publicSiteName.length > 60) throw new Error("El nombre del sitio puede tener hasta 60 caracteres.");
  const publicFullAddress = input.publicFullAddress.trim().replace(/\s+/g, " ");
  if (publicFullAddress.length > 200) throw new Error("El domicilio completo puede tener hasta 200 caracteres.");
  const publicEmail = input.publicEmail.trim().toLowerCase();
  if (publicEmail && (publicEmail.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(publicEmail))) {
    throw new Error("Revisa el correo de contacto.");
  }
  const publicHours = input.publicHours.trim();
  if (publicHours.length > 200) throw new Error("El horario puede tener hasta 200 caracteres.");
  const publicCity = input.publicCity.trim().replace(/\s+/g, " ");
  if (publicCity.length > 80) throw new Error("La ciudad puede tener hasta 80 caracteres.");
  const days = [...new Set(input.publicHoursDays)].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6).sort((a, b) => a - b);
  const hhmm = /^([01]\d|2[0-3]):[0-5]\d$/;
  const open = input.publicHoursOpen.trim();
  const close = input.publicHoursClose.trim();
  if (days.length > 0 || open || close) {
    if (days.length === 0) throw new Error("Elige los días que abre la tienda.");
    if (!hhmm.test(open) || !hhmm.test(close)) throw new Error("Escribe la hora de apertura y de cierre (HH:MM).");
    if (open >= close) throw new Error("La hora de cierre debe ser después de la de apertura.");
  }

  // Al menos un negocio a la vista del cliente.
  const units = BUSINESS_UNITS.filter((u) => input.publicBusinessUnits.includes(u));
  if (units.length === 0) throw new Error("Deja al menos un negocio visible para los clientes.");

  await prisma.branch.update({
    where: { id: DEFAULT_BRANCH_ID },
    data: {
      publicSiteName,
      publicLogoUrl: normalizeImageUrl(input.publicLogoUrl),
      publicFullAddress: publicFullAddress || null,
      ...(input.publicShowAddress !== undefined ? { publicShowAddress: input.publicShowAddress } : {}),
      publicEmail: publicEmail || null,
      publicInstagram: normalizeSocial("publicInstagram", input.publicInstagram),
      publicFacebook: normalizeSocial("publicFacebook", input.publicFacebook),
      publicTiktok: normalizeSocial("publicTiktok", input.publicTiktok),
      publicHours: publicHours || null,
      publicCity: publicCity || null,
      publicHoursDays: days,
      publicHoursOpen: days.length > 0 ? open : null,
      publicHoursClose: days.length > 0 ? close : null,
      webSignupEnabled: input.webSignupEnabled,
      publicBusinessUnits: units,
    },
  });
  revalidatePath("/", "layout");
}));

// Tienda en línea (lib/online-store.ts): abrir/cerrar, recoger en tienda y
// formas de pago. El envío a domicilio y sus zonas van en Administración →
// Envíos (actions/delivery-zones.ts).
export const updateOnlineStoreSettings = safeAction(auditSettings("Tienda en línea", async function updateOnlineStoreSettings(input: {
  onlineStoreEnabled: boolean;
  storePickupEnabled: boolean;
  storePaymentMethods: PaymentMethod[];
  storeReturnDays: number;
  storeGiftMaxPrice: number | null;
  storeLoyaltyText: string;
  // Apertura (lib/store-launch.ts): "" = sin fecha.
  storeLaunchDate?: string;
  storeLaunchTime?: string;
}) {
  await requireConfigActor();
  const launchAt = input.storeLaunchDate?.trim() ? parseLaunchAt(input.storeLaunchDate.trim(), input.storeLaunchTime ?? "") : null;
  if (input.onlineStoreEnabled && !input.storePickupEnabled && !(await deliveryAvailable(prisma))) {
    throw new Error(
      "Activa al menos una forma de entrega: recoger en tienda, o el envío a domicilio con una zona activa en Envíos."
    );
  }
  const payments = PAYMENT_METHODS.filter((m) => input.storePaymentMethods.includes(m));
  if (payments.length === 0) throw new Error("Elige al menos una forma de pago para los pedidos en línea.");
  const returnDays = input.storeReturnDays;
  if (!Number.isInteger(returnDays) || returnDays < 0 || returnDays > 90) {
    throw new Error("Los días para cambios deben ser un número entero de 0 a 90.");
  }
  const giftMax = input.storeGiftMaxPrice === null ? null : money(input.storeGiftMaxPrice, "El precio de Regalos", 100000);
  if (giftMax === 0) throw new Error("El precio de Regalos debe ser mayor a $0; déjalo vacío para no mostrarla.");
  const loyaltyText = input.storeLoyaltyText.replace(/\s+/g, " ").trim();
  if (loyaltyText.length > 80) throw new Error("El texto de la franja de lealtad puede tener hasta 80 caracteres.");

  await prisma.branch.update({
    where: { id: DEFAULT_BRANCH_ID },
    data: {
      onlineStoreEnabled: input.onlineStoreEnabled,
      storePickupEnabled: input.storePickupEnabled,
      storePaymentMethods: payments,
      storeReturnDays: returnDays,
      storeGiftMaxPrice: giftMax,
      storeLoyaltyText: loyaltyText || null,
      ...(input.storeLaunchDate !== undefined ? { storeLaunchAt: launchAt } : {}),
    },
  });
  revalidatePath("/", "layout");
}));

// Guía de tallas de la tienda (/tienda, ficha de cada prenda): tabla libre
// de talla, cuello, pecho, lomo y peso. Vacía = la tienda no la muestra.
export const updateStoreSizeGuide = safeAction(auditSettings("Guía de tallas", async function updateStoreSizeGuide(input: { rows: SizeGuideRow[] }) {
  await requireConfigActor();
  if (input.rows.length > SIZE_GUIDE_MAX_ROWS) throw new Error(`La guía puede tener hasta ${SIZE_GUIDE_MAX_ROWS} tallas.`);
  const filled = input.rows.filter((r) => [r.size, r.neck, r.chest, r.back, r.weight].some((c) => String(c ?? "").trim()));
  if (filled.some((r) => !String(r.size ?? "").trim())) throw new Error("Cada fila de la guía necesita su talla.");
  const rows = parseSizeGuide(filled);
  await prisma.branch.update({
    where: { id: DEFAULT_BRANCH_ID },
    data: { storeSizeGuide: rows.length ? rows : Prisma.DbNull },
  });
  revalidatePath("/", "layout");
}));
