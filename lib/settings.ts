import "server-only";
import { normalizeDeliveryDays, normalizeTimeSlots } from "./delivery-schedule-shared";
import { prisma } from "./prisma";
import { DEFAULT_BRANCH_ID } from "./constants";
import { setAppTimeZone } from "./time";
import { parseSizeGuide } from "./store-sheet";
import { storeComingSoon, storeOpenNow } from "./store-launch";
import { normalizePublicUnits } from "./public-business";
import { freeDeliverySummary } from "./delivery-zones-shared";
import {
  DEFAULT_SETTINGS,
  isValidTimeZone,
  type BusinessSettings,
  type ShortagePolicy,
  type TaxMode,
} from "./settings-shared";

const SHORTAGE_POLICIES: ShortagePolicy[] = ["CONFIRMAR", "GERENTE", "BLOQUEAR"];
const TAX_MODES: TaxMode[] = ["NINGUNO", "INCLUIDO"];
const isHHMM = (v: string | null): v is string => !!v && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

// Ajustes de la sucursal con los defaults aplicados — lo único que debe
// leer el resto del código (no las columnas de Branch directo).
export async function getBusinessSettings(): Promise<BusinessSettings> {
  const [branch, whatsapp, zones] = await Promise.all([
    prisma.branch.findUnique({ where: { id: DEFAULT_BRANCH_ID } }),
    prisma.whatsAppConfig.findUnique({ where: { branchId: DEFAULT_BRANCH_ID } }),
    prisma.deliveryZone.findMany({
      where: { branchId: DEFAULT_BRANCH_ID, isActive: true },
      orderBy: [{ fee: "asc" }, { name: "asc" }],
    }),
  ]);
  if (!branch) return DEFAULT_SETTINGS;
  const whatsappReady = !!whatsapp?.enabled && !!whatsapp.phoneNumberId?.trim() && !!whatsapp.accessToken?.trim();
  const d = DEFAULT_SETTINGS;
  const envTimeZone = process.env.NEXT_PUBLIC_APP_TIME_ZONE || d.timeZone;
  return {
    businessName: branch.businessName?.trim() || d.businessName,
    phone: branch.phone?.trim() || null,
    address: branch.address?.trim() || null,
    timeZone: branch.timeZone && isValidTimeZone(branch.timeZone) ? branch.timeZone : envTimeZone,
    tipPercents: branch.tipPercents ?? d.tipPercents,
    highTipThresholdPercent: branch.highTipThresholdPercent,
    paymentMethods: branch.paymentMethods?.length ? branch.paymentMethods : d.paymentMethods,
    shiftChangeHour: branch.shiftChangeHour,
    shiftWarnHours: branch.shiftWarnHours,
    priceRoundingStep: branch.priceRoundingStep.toNumber(),
    defaultOpeningCash: branch.defaultOpeningCash.toNumber(),
    cashDifferenceTolerance: branch.cashDifferenceTolerance.toNumber(),
    layawayDays: branch.layawayDays,
    loyaltyStampsPerReward: branch.loyaltyStampsPerReward,
    loyaltyMode: branch.loyaltyMode,
    loyaltyEarnMethodCafe: branch.loyaltyEarnMethodCafe,
    loyaltyEarnValueCafe: branch.loyaltyEarnValueCafe.toNumber(),
    loyaltyEarnMethodPetShop: branch.loyaltyEarnMethodPetShop,
    loyaltyEarnValuePetShop: branch.loyaltyEarnValuePetShop.toNumber(),
    loyaltyResetAtTopLevel: branch.loyaltyResetAtTopLevel,
    loyaltyPointsValidDays: branch.loyaltyPointsValidDays,
    loyaltyBudget: {
      pointsPercent: branch.loyaltyBudgetPointsPercent.toNumber(),
      welcomePercent: branch.loyaltyBudgetWelcomePercent.toNumber(),
      rewardsPercent: branch.loyaltyBudgetRewardsPercent.toNumber(),
    },
    loyaltyRedeem: {
      pointValue: branch.loyaltyPointValue.toNumber(),
      rules: {
        CAFE: {
          enabled: branch.loyaltyRedeemEnabledCafe,
          minPurchase: branch.loyaltyRedeemMinCafe.toNumber(),
          maxPercent: branch.loyaltyRedeemPercentCafe,
          maxAmount: branch.loyaltyRedeemMaxCafe.toNumber(),
        },
        PET_SHOP: {
          enabled: branch.loyaltyRedeemEnabledPetShop,
          minPurchase: branch.loyaltyRedeemMinPetShop.toNumber(),
          maxPercent: branch.loyaltyRedeemPercentPetShop,
          maxAmount: branch.loyaltyRedeemMaxPetShop.toNumber(),
        },
      },
    },
    welcomeCouponPercent: branch.welcomeCouponPercent,
    welcomeCouponValidDays: branch.welcomeCouponValidDays,
    welcomeCouponAmount: branch.welcomeCouponAmount.toNumber(),
    welcomeCouponMinPurchase: branch.welcomeCouponMinPurchase.toNumber(),
    birthdayCustomerPercent: branch.birthdayCustomerPercent,
    birthdayPetPercent: branch.birthdayPetPercent,
    birthdayCustomerMaxDiscount: branch.birthdayCustomerMaxDiscount?.toNumber() ?? null,
    birthdayPetMaxDiscount: branch.birthdayPetMaxDiscount?.toNumber() ?? null,
    birthdayCouponValidDays: branch.birthdayCouponValidDays,
    birthdayLeadDays: branch.birthdayLeadDays,
    reminderCafeDays: branch.reminderCafeDays,
    reminderCafeMessage: branch.reminderCafeMessage?.trim() || d.reminderCafeMessage,
    reminderPetShopDays: branch.reminderPetShopDays,
    reminderPersonalCadence: branch.reminderPersonalCadence,
    reminderPetShopMessage: branch.reminderPetShopMessage?.trim() || d.reminderPetShopMessage,
    maxManualDiscountPercent: branch.maxManualDiscountPercent,
    shortagePolicy: SHORTAGE_POLICIES.includes(branch.shortagePolicy as ShortagePolicy)
      ? (branch.shortagePolicy as ShortagePolicy)
      : d.shortagePolicy,
    pinMaxAttempts: branch.pinMaxAttempts,
    pinLockMinutes: branch.pinLockMinutes,
    sessionHours: branch.sessionHours,
    requirePinPerSale: branch.requirePinPerSale,
    requireAdminMfa: branch.requireAdminMfa,
    taxMode: TAX_MODES.includes(branch.taxMode as TaxMode) ? (branch.taxMode as TaxMode) : d.taxMode,
    taxRatePercent: branch.taxRatePercent.toNumber(),
    razonSocial: branch.razonSocial?.trim() || null,
    rfc: branch.rfc?.trim() || null,
    logoUrl: branch.logoUrl?.trim() || null,
    ticketFooterMessage: branch.ticketFooterMessage?.trim() || null,
    ticketPromoMessage: branch.ticketPromoMessage?.trim() || null,
    wifiNetwork: branch.wifiNetwork?.trim() || null,
    wifiPassword: branch.wifiPassword?.trim() || null,
    publicSiteName: branch.publicSiteName?.trim() || d.publicSiteName,
    publicLogoUrl: branch.publicLogoUrl?.trim() || null,
    publicFullAddress: branch.publicFullAddress?.trim() || null,
    publicEmail: branch.publicEmail?.trim() || null,
    publicInstagram: branch.publicInstagram,
    publicFacebook: branch.publicFacebook,
    publicTiktok: branch.publicTiktok,
    publicHours: branch.publicHours?.trim() || null,
    publicCity: branch.publicCity?.trim() || null,
    publicHoursDays: [...new Set(branch.publicHoursDays.filter((d) => d >= 0 && d <= 6))].sort((a, b) => a - b),
    publicHoursOpen: isHHMM(branch.publicHoursOpen) ? branch.publicHoursOpen : null,
    publicHoursClose: isHHMM(branch.publicHoursClose) ? branch.publicHoursClose : null,
    webSignupEnabled: branch.webSignupEnabled,
    onlineStoreEnabled: branch.onlineStoreEnabled,
    storeLaunchAt: branch.storeLaunchAt?.getTime() ?? null,
    publicShowAddress: branch.publicShowAddress,
    storeComingSoon: storeComingSoon(branch),
    storeOpen: storeOpenNow(branch),
    storePickupEnabled: branch.storePickupEnabled,
    storeDeliveryEnabled: branch.storeDeliveryEnabled && zones.length > 0,
    // El más bajo de las zonas activas (cada zona tiene el suyo).
    storeFreeDeliveryFrom: freeDeliverySummary(zones.map((z) => ({ freeFrom: z.freeFrom?.toNumber() ?? null }))).from,
    storeDeliveryCutoff: isHHMM(branch.storeDeliveryCutoff) ? branch.storeDeliveryCutoff : null,
    deliveryZones: zones.map((z) => ({
      id: z.id,
      name: z.name,
      area: z.area?.trim() || null,
      fee: z.fee.toNumber(),
      freeFrom: z.freeFrom?.toNumber() ?? null,
      variantId: z.variantId,
      deliveryDays: normalizeDeliveryDays(z.deliveryDays),
      homeDelivery: z.homeDelivery,
      deliveryPoints: z.deliveryPoints,
      timeSlots: normalizeTimeSlots(z.timeSlots),
    })),
    storePaymentMethods: branch.storePaymentMethods?.length ? branch.storePaymentMethods : d.storePaymentMethods,
    storeReturnDays: branch.storeReturnDays,
    storeGiftMaxPrice: branch.storeGiftMaxPrice?.toNumber() ?? null,
    storeSizeGuide: parseSizeGuide(branch.storeSizeGuide),
    storeLoyaltyText: branch.storeLoyaltyText?.trim() || null,
    publicBusinessUnits: normalizePublicUnits(branch.publicBusinessUnits),
    whatsappPhone: branch.whatsappPhone?.trim() || null,
    whatsappAutoCards: whatsappReady && !!whatsapp?.sendWelcome,
    whatsappAutoOrders: whatsappReady && !!whatsapp?.sendOrders,
  };
}

// Aplica la zona horaria configurada a lib/time.ts en este proceso.
// Se llama al renderizar (app/layout.tsx) y antes de cada Server Action
// (lib/safe-action.ts), así todo cálculo de "hoy", horarios de promoción
// y reportes usa la zona elegida en Configuración → Negocio.
export async function syncAppTimeZone() {
  const branch = await prisma.branch.findUnique({
    where: { id: DEFAULT_BRANCH_ID },
    select: { timeZone: true },
  });
  const tz =
    branch?.timeZone && isValidTimeZone(branch.timeZone)
      ? branch.timeZone
      : process.env.NEXT_PUBLIC_APP_TIME_ZONE || DEFAULT_SETTINGS.timeZone;
  setAppTimeZone(tz);
  return tz;
}
