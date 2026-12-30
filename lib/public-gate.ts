import "server-only";
import { headers } from "next/headers";
import { DEFAULT_SETTINGS, type BusinessSettings } from "./settings-shared";

// server.js marca con este header lo que entra por la puerta pública (el
// túnel de patadeperro.club) y lo borra de lo que entra por la red del café.
export const PUBLIC_GATE_HEADER = "x-puerta-publica";

export async function isPublicRequest(): Promise<boolean> {
  return (await headers()).get(PUBLIC_GATE_HEADER) === "1";
}

// Lo único de Configuración que puede llegar a un navegador de internet:
// app/layout.tsx manda los ajustes completos al cliente (contexto de React),
// y ahí van la contraseña del wifi, el RFC, límites de PIN y descuentos.
// Para las páginas públicas basta con el nombre, contacto y zona horaria.
export function publicSettings(settings: BusinessSettings): BusinessSettings {
  return {
    ...DEFAULT_SETTINGS,
    businessName: settings.businessName,
    phone: settings.phone,
    address: settings.address,
    timeZone: settings.timeZone,
    logoUrl: settings.logoUrl,
    publicSiteName: settings.publicSiteName,
    publicLogoUrl: settings.publicLogoUrl,
    publicFullAddress: settings.publicFullAddress,
    publicEmail: settings.publicEmail,
    publicHours: settings.publicHours,
    publicCity: settings.publicCity,
    publicHoursDays: settings.publicHoursDays,
    publicHoursOpen: settings.publicHoursOpen,
    publicHoursClose: settings.publicHoursClose,
    webSignupEnabled: settings.webSignupEnabled,
    welcomeCouponPercent: settings.welcomeCouponPercent,
    welcomeCouponAmount: settings.welcomeCouponAmount,
    welcomeCouponMinPurchase: settings.welcomeCouponMinPurchase,
    onlineStoreEnabled: settings.onlineStoreEnabled,
    storeLaunchAt: settings.storeLaunchAt,
    publicShowAddress: settings.publicShowAddress,
    storeComingSoon: settings.storeComingSoon,
    storeOpen: settings.storeOpen,
    storePickupEnabled: settings.storePickupEnabled,
    storeDeliveryEnabled: settings.storeDeliveryEnabled,
    storeFreeDeliveryFrom: settings.storeFreeDeliveryFrom,
    deliveryZones: settings.deliveryZones,
    storePaymentMethods: settings.storePaymentMethods,
    storeReturnDays: settings.storeReturnDays,
    storeGiftMaxPrice: settings.storeGiftMaxPrice,
    paymentMethods: settings.paymentMethods,
    whatsappPhone: settings.whatsappPhone,
  };
}
