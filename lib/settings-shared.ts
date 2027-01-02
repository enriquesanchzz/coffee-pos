import type { BusinessUnit, LoyaltyEarnMethod, LoyaltyMode, PaymentMethod } from "@prisma/client";
import { DEFAULT_LOYALTY_BUDGET, type LoyaltyBudget } from "./loyalty-budget-shared";
import { DEFAULT_REDEEM_RULE, type RedeemConfig } from "./loyalty-redeem-shared";
import type { SizeGuideRow } from "./store-sheet";

// Ajustes del sistema que antes estaban fijos en el código. Viven como
// columnas de Branch (sucursal única, DEFAULT_BRANCH_ID); lib/settings.ts
// los lee en el servidor y los componentes cliente los reciben como props.
// Este archivo no importa nada de servidor para poder usarse en ambos lados.

export const DEFAULT_BUSINESS_NAME = "Nomada Café";

export type ShortagePolicy = "CONFIRMAR" | "GERENTE" | "BLOQUEAR";
export type TaxMode = "NINGUNO" | "INCLUIDO";

export const SHORTAGE_POLICY_LABELS: Record<ShortagePolicy, string> = {
  CONFIRMAR: "Cualquier cajero puede confirmar la venta",
  GERENTE: "Solo gerente o administrador puede confirmar",
  BLOQUEAR: "No se permite vender sin insumos",
};

export const TAX_MODE_LABELS: Record<TaxMode, string> = {
  NINGUNO: "No desglosar impuestos",
  INCLUIDO: "Precios con IVA incluido (se desglosa en el cobro)",
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  EFECTIVO: "Efectivo",
  TARJETA: "Tarjeta",
  TRANSFERENCIA: "Transferencia",
  VALE: "Vale",
};

// Métodos que se pueden activar en Configuración → Cobro y en la tienda en
// línea. VALE no: solo se cobra con el código de un vale (ver Voucher).
export const CONFIGURABLE_PAYMENT_METHODS: PaymentMethod[] = ["EFECTIVO", "TARJETA", "TRANSFERENCIA"];

// Zona de envío activa (Administración → Envíos). variantId: la variante
// de "Envío a domicilio" que la caja agrega a la venta.
export type DeliveryZoneOption = {
  id: string;
  name: string;
  area: string | null;
  fee: number;
  // Envío gratis desde este subtotal en la zona; null = sin envío gratis.
  freeFrom: number | null;
  variantId: string;
  // Días de reparto (0 = domingo); vacío = sin fecha de entrega.
  deliveryDays: number[];
  // A domicilio y/o en puntos de entrega, y horarios ("10:00-12:00").
  homeDelivery: boolean;
  deliveryPoints: string[];
  timeSlots: string[];
};

export type BusinessSettings = {
  businessName: string;
  phone: string | null;
  address: string | null;
  timeZone: string;
  tipPercents: number[];
  highTipThresholdPercent: number;
  paymentMethods: PaymentMethod[];
  shiftChangeHour: number;
  // El POS avisa si el turno de caja lleva más de estas horas abierto.
  shiftWarnHours: number;
  layawayDays: number; // plazo para liquidar un apartado
  // Redondeo de leches y extras calculados del POS (lib/price-rounding.ts).
  priceRoundingStep: number;
  defaultOpeningCash: number;
  cashDifferenceTolerance: number;
  loyaltyStampsPerReward: number;
  loyaltyMode: LoyaltyMode;
  // Cómo gana puntos cada negocio (lib/loyalty-earn.ts).
  loyaltyEarnMethodCafe: LoyaltyEarnMethod;
  loyaltyEarnValueCafe: number;
  loyaltyEarnMethodPetShop: LoyaltyEarnMethod;
  loyaltyEarnValuePetShop: number;
  loyaltyResetAtTopLevel: boolean;
  // Días de vida de los puntos canjeables (0 = no vencen).
  loyaltyPointsValidDays: number;
  // Canje de puntos (lib/loyalty-redeem-shared.ts).
  loyaltyRedeem: RedeemConfig;
  // Presupuesto de recompensas (% de ventas), indicador del reporte.
  loyaltyBudget: LoyaltyBudget;
  welcomeCouponPercent: number;
  welcomeCouponValidDays: number | null;
  // Bienvenida en pesos (manda sobre el %) y compra mínima para usarla.
  welcomeCouponAmount: number;
  welcomeCouponMinPurchase: number;
  birthdayCustomerPercent: number;
  birthdayPetPercent: number;
  // Tope en pesos de cada cupón de cumpleaños (null = sin tope).
  birthdayCustomerMaxDiscount: number | null;
  birthdayPetMaxDiscount: number | null;
  birthdayCouponValidDays: number;
  birthdayLeadDays: number;
  // Recordatorios (lib/reminders.ts): días (0 = apagado) y mensaje ya
  // resuelto (el guardado o el de por defecto).
  reminderCafeDays: number;
  reminderCafeMessage: string;
  reminderPetShopDays: number;
  reminderPetShopMessage: string;
  reminderPersonalCadence: boolean;
  maxManualDiscountPercent: number | null;
  shortagePolicy: ShortagePolicy;
  pinMaxAttempts: number;
  pinLockMinutes: number;
  sessionHours: number;
  // Pedir PIN o tarjeta al empezar cada venta (ver lib/session.ts
  // posIdentified).
  requirePinPerSale: boolean;
  // Administradores con verificación en dos pasos obligatoria.
  requireAdminMfa: boolean;
  taxMode: TaxMode;
  taxRatePercent: number;
  // Ticket impreso (lib/receipt.ts) — ver Configuración → Ticket.
  razonSocial: string | null;
  rfc: string | null;
  logoUrl: string | null;
  ticketFooterMessage: string | null;
  ticketPromoMessage: string | null;
  wifiNetwork: string | null;
  wifiPassword: string | null;
  // Sitio público (Administración → Sitio web): marca que ven los clientes
  // en el registro y la tarjeta, y si el registro en línea está abierto.
  publicSiteName: string;
  publicLogoUrl: string | null;
  // Contacto completo de las páginas públicas (aviso, términos, pie, recoger).
  publicFullAddress: string | null;
  publicEmail: string | null;
  // Redes sociales: link completo (lib/social-links.ts).
  publicInstagram: string | null;
  publicFacebook: string | null;
  publicTiktok: string | null;
  publicHours: string | null;
  // Ciudad y horario estructurado (0 = domingo … 6 = sábado; "HH:MM").
  // Los textos públicos salen de aquí (lib/store-text.ts), nunca fijos.
  publicCity: string | null;
  publicHoursDays: number[];
  publicHoursOpen: string | null;
  publicHoursClose: string | null;
  webSignupEnabled: boolean;
  // Tienda en línea (lib/online-store.ts).
  onlineStoreEnabled: boolean;
  // Apertura (lib/store-launch.ts): fecha en ms o null; storeComingSoon =
  // todavía no llega; storeOpen = el público ve el catálogo y compra.
  storeLaunchAt: number | null;
  // false = el pie de la tienda no muestra el domicilio (solo en línea).
  publicShowAddress: boolean;
  storeComingSoon: boolean;
  storeOpen: boolean;
  storePickupEnabled: boolean;
  // Envío a domicilio (Administración → Envíos): encendido solo si además
  // hay al menos una zona activa. Envío gratis desde, en cualquier zona.
  storeDeliveryEnabled: boolean;
  storeFreeDeliveryFrom: number | null;
  // Entregas programadas: hasta esta hora ("HH:MM") el pedido puede ser para hoy.
  storeDeliveryCutoff: string | null;
  // Zonas activas, de la más barata a la más cara.
  deliveryZones: DeliveryZoneOption[];
  storePaymentMethods: PaymentMethod[];
  storeReturnDays: number;
  // Colección automática "Regalos por menos de $X"; null = apagada.
  storeGiftMaxPrice: number | null;
  // Guía de tallas de la tienda (lib/store-sheet.ts); vacía = sin guía.
  storeSizeGuide: SizeGuideRow[];
  // Franja de lealtad de la tienda; null = sin franja.
  storeLoyaltyText: string | null;
  // Negocios que ve el cliente (lib/public-business.ts); nunca vacía.
  publicBusinessUnits: BusinessUnit[];
  // WhatsApp (Configuración → WhatsApp). whatsappPhone: el número al que
  // escriben los clientes (null = el teléfono del negocio). whatsappAuto*:
  // si la API de Meta está conectada y ese aviso sale solo; las
  // credenciales nunca llegan aquí (lib/whatsapp.ts).
  whatsappPhone: string | null;
  whatsappAutoCards: boolean;
  whatsappAutoOrders: boolean;
};

export const DEFAULT_PUBLIC_SITE_NAME = "Pata de Perro";

// Mensajes de recordatorio por defecto. Marcadores: {cliente} (nombre de
// pila), {negocio}, y en Pet Shop {productos} y {mascota}.
export const DEFAULT_REMINDER_CAFE_MESSAGE =
  "¡Hola, {cliente}! ☕ Hace tiempo que no te vemos por {negocio} y te extrañamos. Te esperamos pronto para tu próximo café.";
export const DEFAULT_REMINDER_PET_SHOP_MESSAGE =
  "¡Hola, {cliente}! 🐾 ¿Qué tal le fue a {mascota} con {productos}? Cuando quieras más, en {negocio} te esperamos.";
export const REMINDER_PLACEHOLDERS = {
  CAFE: ["{cliente}", "{negocio}"],
  PET_SHOP: ["{cliente}", "{negocio}", "{productos}", "{mascota}"],
} as const;

export const DEFAULT_TICKET_FOOTER_MESSAGE = "¡Gracias por su compra!";

// Mismos valores que los @default del schema (y que el comportamiento
// anterior, cuando eran constantes).
export const DEFAULT_SETTINGS: BusinessSettings = {
  businessName: DEFAULT_BUSINESS_NAME,
  phone: null,
  address: null,
  timeZone: "America/Mexico_City",
  tipPercents: [10, 15, 20],
  highTipThresholdPercent: 50,
  paymentMethods: ["EFECTIVO", "TARJETA", "TRANSFERENCIA"],
  shiftChangeHour: 14,
  shiftWarnHours: 24,
  layawayDays: 30,
  priceRoundingStep: 1,
  defaultOpeningCash: 0,
  cashDifferenceTolerance: 0,
  loyaltyStampsPerReward: 5,
  loyaltyMode: "SEPARADO",
  loyaltyEarnMethodCafe: "POR_MONTO",
  loyaltyEarnValueCafe: 50,
  loyaltyEarnMethodPetShop: "POR_MONTO",
  loyaltyEarnValuePetShop: 50,
  loyaltyResetAtTopLevel: false,
  loyaltyPointsValidDays: 90,
  loyaltyRedeem: { pointValue: 1, rules: { CAFE: DEFAULT_REDEEM_RULE, PET_SHOP: DEFAULT_REDEEM_RULE } },
  loyaltyBudget: DEFAULT_LOYALTY_BUDGET,
  // Programa de lealtad 2027: bienvenida de $20 (compra mínima $400, 30
  // días); cumpleaños 5% con tope de $30 (cliente) y $50 (mascota).
  welcomeCouponPercent: 0,
  welcomeCouponValidDays: 30,
  welcomeCouponAmount: 20,
  welcomeCouponMinPurchase: 400,
  birthdayCustomerPercent: 5,
  birthdayPetPercent: 5,
  birthdayCustomerMaxDiscount: 30,
  birthdayPetMaxDiscount: 50,
  birthdayCouponValidDays: 30,
  birthdayLeadDays: 15,
  reminderCafeDays: 30,
  reminderCafeMessage: DEFAULT_REMINDER_CAFE_MESSAGE,
  reminderPetShopDays: 30,
  reminderPersonalCadence: true,
  reminderPetShopMessage: DEFAULT_REMINDER_PET_SHOP_MESSAGE,
  maxManualDiscountPercent: null,
  shortagePolicy: "CONFIRMAR",
  pinMaxAttempts: 5,
  pinLockMinutes: 5,
  sessionHours: 12,
  requirePinPerSale: true,
  requireAdminMfa: false,
  taxMode: "NINGUNO",
  taxRatePercent: 16,
  razonSocial: null,
  rfc: null,
  logoUrl: null,
  ticketFooterMessage: null,
  ticketPromoMessage: null,
  wifiNetwork: null,
  wifiPassword: null,
  publicSiteName: DEFAULT_PUBLIC_SITE_NAME,
  publicLogoUrl: null,
  publicFullAddress: null,
  publicEmail: null,
  publicInstagram: null,
  publicFacebook: null,
  publicTiktok: null,
  publicHours: null,
  publicCity: null,
  publicHoursDays: [],
  publicHoursOpen: null,
  publicHoursClose: null,
  webSignupEnabled: true,
  onlineStoreEnabled: false,
  storeLaunchAt: null,
  publicShowAddress: true,
  storeComingSoon: false,
  storeOpen: false,
  storePickupEnabled: true,
  storeDeliveryEnabled: false,
  storeFreeDeliveryFrom: null,
  storeDeliveryCutoff: "12:00",
  deliveryZones: [],
  storePaymentMethods: ["EFECTIVO", "TARJETA", "TRANSFERENCIA"],
  storeReturnDays: 7,
  storeGiftMaxPrice: null,
  storeSizeGuide: [],
  storeLoyaltyText: null,
  publicBusinessUnits: ["CAFE", "PET_SHOP"],
  whatsappPhone: null,
  whatsappAutoCards: false,
  whatsappAutoOrders: false,
};

// IVA contenido en un total con impuesto incluido: total − total ÷ (1 + tasa).
export function includedTax(total: number, settings: Pick<BusinessSettings, "taxMode" | "taxRatePercent">) {
  if (settings.taxMode !== "INCLUIDO" || !(settings.taxRatePercent > 0)) return 0;
  const rate = settings.taxRatePercent / 100;
  return Math.round((total - total / (1 + rate)) * 100) / 100;
}

export function isValidTimeZone(tz: string) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

// Zonas más comunes para el selector (México primero).
export const COMMON_TIME_ZONES = [
  { value: "America/Mexico_City", label: "Centro (Ciudad de México, Guadalajara, Monterrey)" },
  { value: "America/Cancun", label: "Sureste (Cancún, Quintana Roo)" },
  { value: "America/Chihuahua", label: "Chihuahua" },
  { value: "America/Mazatlan", label: "Pacífico (Mazatlán, Sinaloa, Nayarit, BCS)" },
  { value: "America/Hermosillo", label: "Sonora (Hermosillo)" },
  { value: "America/Tijuana", label: "Noroeste (Tijuana, Baja California)" },
  { value: "America/Bogota", label: "Bogotá" },
  { value: "America/Lima", label: "Lima" },
  { value: "America/Santiago", label: "Santiago" },
  { value: "America/Argentina/Buenos_Aires", label: "Buenos Aires" },
  { value: "Europe/Madrid", label: "Madrid" },
];

export function tooManyAttemptsText(minutes: number) {
  return `Demasiados intentos fallidos. Espera ${minutes} minuto${minutes === 1 ? "" : "s"} antes de volver a intentar.`;
}

// Pantalla de "¿Quién atiende esta venta?" (PIN por venta): la misma de
// entrar por PIN, en modo venta.
export const IDENTIFY_FOR_SALE_PATH = "/?venta=1";

// "$1,200", "$12.50".
function pesosText(value: number): string {
  return `$${value.toLocaleString("es-MX", { minimumFractionDigits: Number.isInteger(value) ? 0 : 2, maximumFractionDigits: 2 })}`;
}

type WelcomeSettings = Pick<BusinessSettings, "welcomeCouponAmount" | "welcomeCouponPercent" | "welcomeCouponMinPurchase">;

// Valor del cupón de bienvenida ("$20" o "10%"); null = no se regala. En
// pesos manda sobre el % (lib/welcome-coupon.ts).
export function welcomeCouponValue(s: WelcomeSettings): string | null {
  if (s.welcomeCouponAmount > 0) return pesosText(s.welcomeCouponAmount);
  if (s.welcomeCouponPercent > 0) return `${s.welcomeCouponPercent}%`;
  return null;
}

// "un cupón de $20 (en compras desde $400)" / "un cupón de 10%".
export function welcomeCouponPhrase(s: WelcomeSettings): string | null {
  const value = welcomeCouponValue(s);
  if (!value) return null;
  const min = s.welcomeCouponAmount > 0 && s.welcomeCouponMinPurchase > 0 ? ` (en compras desde ${pesosText(s.welcomeCouponMinPurchase)})` : "";
  return `un cupón de ${value}${min}`;
}

// "5%" / "5% (hasta $30)".
export function birthdayCouponText(percent: number, maxDiscount: number | null): string {
  return maxDiscount ? `${percent}% (hasta ${pesosText(maxDiscount)})` : `${percent}%`;
}
