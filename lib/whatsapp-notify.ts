import type { OnlinePayment, ReminderKind } from "@prisma/client";
import { after } from "next/server";
import { onlineOrderTotal } from "./online-order-price";
import { prisma } from "./prisma";
import { DEFAULT_BRANCH_ID } from "./constants";
import { DEFAULT_SETTINGS, isValidTimeZone } from "./settings-shared";
import { getAppTimeZone, setAppTimeZone, zonedClock, zonedDateKey } from "./time";
import { formatCurrency } from "./utils";
import { getDueReminders, joinNames } from "./reminders";
import { getUpcomingBirthdays, issueDueBirthdayCoupons } from "./birthdays";
import { WELCOME_COUPON_PREFIX } from "./welcome-coupon";
import { getWhatsAppConfig, isWhatsAppReady, queueWhatsApp, type QueuedWhatsApp } from "./whatsapp";

// Qué aviso de WhatsApp sale en cada momento (lib/whatsapp.ts los manda):
// - Pedidos en línea: recibido, listo / en camino y cancelado.
// - Tarjeta de lealtad: bienvenida (con cupón) y reenvío desde caja.
// - Una vez al día, desde la hora de Configuración → WhatsApp:
//   recordatorios de recompra y cumpleaños, solo a clientes que aceptaron
//   recibir WhatsApp (Customer.whatsappOptInAt), como pide Meta para los
//   mensajes de marketing.
//
// Sin "server-only": también lo corre la tarea de fondo (instrumentation.ts).

async function branchInfo() {
  const branch = await prisma.branch.findUnique({ where: { id: DEFAULT_BRANCH_ID } });
  if (branch?.timeZone && isValidTimeZone(branch.timeZone)) setAppTimeZone(branch.timeZone);
  return {
    businessName: branch?.businessName?.trim() || DEFAULT_SETTINGS.businessName,
    siteName: branch?.publicSiteName?.trim() || DEFAULT_SETTINGS.publicSiteName,
    address: branch?.address?.trim() || null,
    welcomeCouponPercent: branch?.welcomeCouponPercent ?? DEFAULT_SETTINGS.welcomeCouponPercent,
    reminderCafeDays: branch?.reminderCafeDays ?? DEFAULT_SETTINGS.reminderCafeDays,
    reminderCafeMessage: branch?.reminderCafeMessage?.trim() || DEFAULT_SETTINGS.reminderCafeMessage,
    reminderPetShopDays: branch?.reminderPetShopDays ?? DEFAULT_SETTINGS.reminderPetShopDays,
    reminderPetShopMessage: branch?.reminderPetShopMessage?.trim() || DEFAULT_SETTINGS.reminderPetShopMessage,
    reminderPersonalCadence: branch?.reminderPersonalCadence ?? DEFAULT_SETTINGS.reminderPersonalCadence,
  };
}

// Dominio público para los links (tienda, tarjeta).
export function siteOrigin() {
  const site = (process.env.NEXT_PUBLIC_SITE_URL || process.env.PUBLIC_SITE_URL || "").trim().replace(/\/+$/, "");
  return site || `http://localhost:${process.env.PORT || 3000}`;
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

// ── Pedidos en línea ───────────────────────────────────────────────────

export type OrderStage = "RECIBIDO" | "LISTO" | "CANCELADO";

function cancelReasonText(reason: string | null, payment: OnlinePayment | null) {
  const text = reason || "no especificado";
  if (payment?.status !== "REEMBOLSADO") return text;
  return `${text.replace(/\.$/, "")}. Te reembolsamos ${formatCurrency(payment.amount.toNumber())} a tu tarjeta`;
}

export async function notifyOrderWhatsApp(orderId: string, stage: OrderStage): Promise<QueuedWhatsApp | null> {
  const order = await prisma.onlineOrder.findUnique({ where: { id: orderId }, include: { onlinePayment: true } });
  if (!order) return null;
  const info = await branchInfo();
  const url = `${siteOrigin()}/tienda/pedido/${order.publicToken}`;
  const paid = order.onlinePayment?.status === "PAGADO";
  // "Total a pagar: …" en las plantillas de listo y en camino.
  const total = paid ? `${formatCurrency(0)} (ya pagaste en línea)` : formatCurrency(onlineOrderTotal(order));
  const name = firstName(order.name);
  const base = { phone: order.phone, customerId: order.customerId, onlineOrderId: order.id };

  if (stage === "RECIBIDO") {
    return queueWhatsApp({ ...base, kind: "PEDIDO_RECIBIDO", dedupeKey: `pedido:${order.id}:RECIBIDO`, params: [name, order.folio, info.siteName, url] });
  }
  if (stage === "CANCELADO") {
    return queueWhatsApp({
      ...base,
      kind: "PEDIDO_CANCELADO",
      dedupeKey: `pedido:${order.id}:CANCELADO`,
      params: [name, order.folio, cancelReasonText(order.cancelReason, order.onlinePayment)],
    });
  }
  return order.fulfillment === "RECOGER"
    ? queueWhatsApp({
        ...base,
        kind: "PEDIDO_LISTO",
        dedupeKey: `pedido:${order.id}:LISTO`,
        params: [name, order.folio, info.address ? `${info.siteName} (${info.address})` : info.siteName, total, url],
      })
    : queueWhatsApp({ ...base, kind: "PEDIDO_EN_CAMINO", dedupeKey: `pedido:${order.id}:LISTO`, params: [name, order.folio, total, url] });
}

// ── Tarjeta de lealtad ─────────────────────────────────────────────────

// welcome: al darse de alta (con su cupón de bienvenida, si tiene uno
// activo). Si no, el reenvío de la tarjeta. `nonce` distingue un reenvío
// de otro (cada clic manda uno); la bienvenida sale una sola vez.
export async function sendLoyaltyCardWhatsApp(
  customerId: string,
  options: { welcome: boolean; nonce?: string }
): Promise<QueuedWhatsApp | null> {
  const customer = await prisma.customer.findUnique({
    where: { id: customerId },
    include: {
      loyaltyCard: true,
      discountCodes: {
        // El que se activó con una compra ya se avisó (sendWelcomeCouponWhatsApp).
        where: { code: { startsWith: WELCOME_COUPON_PREFIX }, isActive: true, usedAt: null, activatedBySaleId: null },
        orderBy: { id: "desc" },
        take: 1,
      },
    },
  });
  if (!customer?.phone || !customer.loyaltyCard?.code) return null;
  const info = await branchInfo();
  const cardUrl = `${siteOrigin()}/lealtad/${customer.loyaltyCard.code}`;
  const coupon = customer.discountCodes[0];
  const base = { phone: customer.phone, customerId: customer.id };
  // La plantilla aprobada dice "cupón de {{4}}%": un cupón en pesos va con
  // la de tarjeta (el cupón aparece en la tarjeta y en caja).
  if (options.welcome && coupon && coupon.type === "PORCENTAJE" && coupon.value.greaterThan(0)) {
    return queueWhatsApp({
      ...base,
      kind: "BIENVENIDA",
      dedupeKey: `bienvenida:${customer.id}`,
      params: [firstName(customer.name), info.siteName, cardUrl, String(coupon.value.toNumber()), coupon.code],
    });
  }
  return queueWhatsApp({
    ...base,
    kind: "TARJETA",
    dedupeKey: options.welcome ? `bienvenida:${customer.id}` : `tarjeta:${customer.id}:${options.nonce ?? Date.now()}`,
    params: [firstName(customer.name), info.siteName, cardUrl],
  });
}

// Su primera compra activó el cupón de bienvenida: se le avisa una sola vez
// (dedupeKey por cupón) y solo si aceptó WhatsApp.
export async function sendWelcomeCouponWhatsApp(discountCodeId: string): Promise<QueuedWhatsApp | null> {
  const coupon = await prisma.discountCode.findUnique({
    where: { id: discountCodeId },
    include: { customer: { include: { loyaltyCard: true } } },
  });
  const customer = coupon?.customer;
  if (!coupon || !coupon.isActive || coupon.usedAt || !customer?.phone || !customer.whatsappOptInAt || !customer.loyaltyCard?.code) return null;
  const info = await branchInfo();
  const cardUrl = `${siteOrigin()}/lealtad/${customer.loyaltyCard.code}`;
  const base = { phone: customer.phone, customerId: customer.id, dedupeKey: `cupon-bienvenida:${coupon.id}` };
  // La plantilla aprobada dice "cupón de {{4}}%": uno en pesos va con la de
  // tarjeta (el cupón se ve en la tarjeta y en caja).
  if (coupon.type !== "PORCENTAJE") {
    return queueWhatsApp({ ...base, kind: "TARJETA", params: [firstName(customer.name), info.siteName, cardUrl] });
  }
  return queueWhatsApp({
    ...base,
    kind: "BIENVENIDA",
    params: [firstName(customer.name), info.siteName, cardUrl, String(coupon.value.toNumber()), coupon.code],
  });
}

// Después de responder, para no hacer esperar a la caja.
export function notifyWelcomeCoupons(discountCodeIds: string[]) {
  for (const id of discountCodeIds) {
    after(() => sendWelcomeCouponWhatsApp(id).catch((err) => console.error("[whatsapp] cupón de bienvenida", err)));
  }
}

// ── Envío diario: recordatorios y cumpleaños ───────────────────────────

const DAILY_CAP = 150; // tope por corrida, por si algo se sale de control
const LAST_SEND_HOUR = 20; // después de las 8 p. m. ya no se manda nada

export type DailyResult = { ran: boolean; reason?: string; reminders: number; birthdays: number };

export async function runDailyWhatsApp(options: { now?: Date; force?: boolean } = {}): Promise<DailyResult> {
  const now = options.now ?? new Date();
  const config = await getWhatsAppConfig();
  const empty = { reminders: 0, birthdays: 0 };
  if (!isWhatsAppReady(config)) return { ran: false, reason: "WhatsApp no está conectado.", ...empty };
  if (!config.sendReminders && !config.sendBirthdays) return { ran: false, reason: "Recordatorios y cumpleaños están apagados.", ...empty };

  const info = await branchInfo();
  const todayKey = zonedDateKey(now);
  if (!options.force) {
    const { hour } = zonedClock(now);
    if (hour < config.dailyHour || hour >= LAST_SEND_HOUR) return { ran: false, reason: "Fuera de horario.", ...empty };
    // Solo una corrida por día, aunque haya dos procesos.
    const claimed = await prisma.whatsAppConfig.updateMany({
      where: { branchId: config.branchId, OR: [{ lastDailyRunKey: null }, { lastDailyRunKey: { not: todayKey } }] },
      data: { lastDailyRunKey: todayKey },
    });
    if (claimed.count === 0) return { ran: false, reason: "Ya se mandó hoy.", ...empty };
  }

  let budget = DAILY_CAP;
  const result: DailyResult = { ran: true, reminders: 0, birthdays: 0 };

  if (config.sendReminders && budget > 0) {
    const due = await getDueReminders(info, now);
    const customers = await prisma.customer.findMany({
      where: { id: { in: due.map((d) => d.customerId) }, mergedIntoId: null, whatsappOptInAt: { not: null }, phone: { not: null } },
      select: { id: true, pets: { select: { name: true }, orderBy: { createdAt: "asc" } } },
    });
    const optedIn = new Map(customers.map((c) => [c.id, c]));
    for (const r of due) {
      const customer = optedIn.get(r.customerId);
      if (!customer || !r.phone || budget <= 0) continue;
      const kind = r.kind === "PET_SHOP_RESURTIDO" ? "RECORDATORIO_PET" : "RECORDATORIO_CAFE";
      const names = r.products.map((p) => p.name);
      const products = names.length > 3 ? `${names.slice(0, 3).join(", ")} y más` : joinNames(names);
      const params =
        kind === "RECORDATORIO_PET"
          ? [
              firstName(r.customerName),
              customer.pets.length > 0 ? joinNames(customer.pets.map((p) => p.name)) : "tu mascota",
              products,
              info.siteName,
            ]
          : [firstName(r.customerName), info.businessName];
      const sent = await queueWhatsApp({
        kind,
        dedupeKey: `recordatorio:${r.kind}:${r.customerId}:${todayKey}`,
        phone: r.phone,
        customerId: r.customerId,
        params,
      });
      if (!sent || sent.duplicate || sent.status === "FALLIDO") continue;
      budget -= 1;
      result.reminders += 1;
      // Atendido: no vuelve a salir hasta que el cliente compre otra vez
      // (igual que al mandarlo a mano desde Clientes → Recordatorios).
      const productIds: (string | null)[] = r.kind === "PET_SHOP_RESURTIDO" ? r.products.map((p) => p.id) : [null];
      await prisma.customerReminder.createMany({
        data: productIds.map((productId) => ({ customerId: r.customerId, kind: r.kind as ReminderKind, productId, action: "ENVIADO" as const })),
      });
    }
  }

  if (config.sendBirthdays && budget > 0) {
    await issueDueBirthdayCoupons(now);
    const birthdays = (await getUpcomingBirthdays(0, now)).filter((b) => b.daysAway <= 0 && b.coupon?.status === "disponible");
    const optedIn = new Set(
      (
        await prisma.customer.findMany({
          where: { id: { in: birthdays.map((b) => b.customerId) }, mergedIntoId: null, whatsappOptInAt: { not: null } },
          select: { id: true },
        })
      ).map((c) => c.id)
    );
    for (const b of birthdays) {
      if (!optedIn.has(b.customerId) || !b.phone || !b.coupon || budget <= 0) continue;
      const percent = b.coupon.label.split(" · ")[0];
      const validity = b.coupon.expiresAt
        ? `válido hasta el ${new Date(b.coupon.expiresAt).toLocaleDateString("es-MX", { day: "numeric", month: "short", year: "numeric", timeZone: getAppTimeZone() })}`
        : "sin fecha de vencimiento";
      const sent = await queueWhatsApp(
        b.kind === "CLIENTE"
          ? {
              kind: "CUMPLEANOS_CLIENTE",
              dedupeKey: `cumple:${b.key}`,
              phone: b.phone,
              customerId: b.customerId,
              params: [firstName(b.customerName), info.businessName, percent, b.coupon.code, validity],
            }
          : {
              kind: "CUMPLEANOS_MASCOTA",
              dedupeKey: `cumple:${b.key}`,
              phone: b.phone,
              customerId: b.customerId,
              params: [firstName(b.customerName), b.name, info.siteName, percent, b.coupon.code, validity],
            }
      );
      if (!sent || sent.duplicate || sent.status === "FALLIDO") continue;
      budget -= 1;
      result.birthdays += 1;
    }
  }
  return result;
}
