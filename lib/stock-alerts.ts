import "server-only";
import { headers } from "next/headers";
import { prisma } from "./prisma";
import { DEFAULT_BRANCH_ID } from "./constants";
import { normalizePhoneMx } from "./validation";
import { toWhatsAppNumber } from "./utils";
import { absoluteUrl } from "./public-site";
import { DEFAULT_SETTINGS } from "./settings-shared";
import { getStoreVariantStock } from "./online-store";
import { getSignedInCustomer } from "./customer-account";
import { queueWhatsApp, willSendWhatsApp } from "./whatsapp";
import { zonedClock } from "./time";
import { syncAppTimeZone } from "./settings";
import {
  MAX_PENDING_PER_PHONE,
  STOCK_ALERT_BATCH,
  STOCK_ALERT_PERIOD_DAYS,
  STOCK_ALERT_RESULT_DAYS,
  cleanStockAlertInput,
  firstName,
  summarizeStockAlertResults,
  stockAlertMessage,
  withinStockAlertHours,
} from "./stock-alerts-shared";
import { storeOpenNow } from "./store-launch";

// "Avísame cuando llegue" (tienda en línea). El cliente deja nombre y
// WhatsApp en una opción agotada (app/api/tienda/avisame). Cuando vuelve a
// haber existencia:
//   - con WhatsApp conectado y "Avísame cuando llegue" encendido
//     (Administración → WhatsApp), sale solo (processStockAlerts, cada
//     minuto desde lib/whatsapp-scheduler.ts, de 9 a 20 h);
//   - si no, aparece en Clientes → Avísame con su link wa.me.
// Cada aviso se manda una vez. Guía: docs/avisame.md.

export class StockAlertError extends Error {}

const WINDOW_MS = 60 * 60 * 1000;
const MAX_PER_IP = 8;
const MAX_TOTAL = 200;
const perIp = new Map<string, number[]>();
let total: number[] = [];

async function takeSlot() {
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const now = Date.now();
  const mine = (perIp.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  total = total.filter((t) => now - t < WINDOW_MS);
  if (mine.length >= MAX_PER_IP || total.length >= MAX_TOTAL) {
    throw new StockAlertError("Demasiados avisos seguidos. Intenta más tarde o escríbenos por WhatsApp.");
  }
  mine.push(now);
  total.push(now);
  perIp.set(ip, mine);
  if (perIp.size > 5000) perIp.clear();
}

const PENDING = { notifiedAt: null, cancelledAt: null } as const;

export async function createStockAlert(raw: Record<string, unknown>) {
  let input;
  let phone: string | null;
  try {
    input = cleanStockAlertInput(raw);
    phone = normalizePhoneMx(typeof raw.phone === "string" ? raw.phone : "", "Tu WhatsApp");
  } catch (err) {
    throw new StockAlertError(err instanceof Error ? err.message : "Revisa tus datos.");
  }
  if (!phone) throw new StockAlertError("Escribe tu WhatsApp.");
  // Bot: se responde como si nada.
  if (input.honeypot) return;

  const branch = await prisma.branch.findUnique({ where: { id: DEFAULT_BRANCH_ID }, select: { onlineStoreEnabled: true, storeLaunchAt: true } });
  if (!branch || !storeOpenNow(branch)) throw new StockAlertError("La tienda en línea no está disponible.");

  const stock = (await getStoreVariantStock([input.variantId])).get(input.variantId);
  if (!stock) throw new StockAlertError("Ese producto ya no está en la tienda.");
  if (stock.available > 0) throw new StockAlertError("¡Ya hay! Agrégalo a tu carrito.");

  const already = await prisma.stockAlert.findFirst({
    where: { productVariantId: input.variantId, phone, ...PENDING },
    select: { id: true },
  });
  if (already) return;

  await takeSlot();
  const pending = await prisma.stockAlert.count({ where: { phone, ...PENDING } });
  if (pending >= MAX_PENDING_PER_PHONE) {
    throw new StockAlertError("Ya tienes muchos avisos esperando. Te escribimos en cuanto lleguen.");
  }

  // Se liga al cliente: el de la sesión de la tienda o el del mismo teléfono.
  const signedIn = await getSignedInCustomer();
  const customerId =
    signedIn?.id ?? (await prisma.customer.findUnique({ where: { phone }, select: { id: true } }))?.id ?? null;

  await prisma.stockAlert.create({
    data: { productVariantId: input.variantId, phone, name: input.name, customerId },
  });
}

export type ReadyStockAlert = {
  id: string;
  name: string;
  phone: string;
  customerId: string | null;
  productId: string;
  label: string;
  createdAt: Date;
  message: string;
  url: string | null;
  whatsAppHref: string | null;
};

export type WaitingStockAlerts = { variantId: string; label: string; count: number; oldest: Date };

async function siteName() {
  const branch = await prisma.branch.findUnique({ where: { id: DEFAULT_BRANCH_ID }, select: { publicSiteName: true } });
  return branch?.publicSiteName?.trim() || DEFAULT_SETTINGS.publicSiteName;
}

// Pendientes divididos en: listos para avisar (ya hay existencia) y
// esperando (por opción). Los de opciones que salieron de la tienda no
// aparecen (quedan guardados por si vuelven).
export async function getStockAlertBoard(): Promise<{ ready: ReadyStockAlert[]; waiting: WaitingStockAlerts[] }> {
  const alerts = await prisma.stockAlert.findMany({
    where: PENDING,
    orderBy: { createdAt: "asc" },
    take: 2000,
    select: { id: true, name: true, phone: true, customerId: true, productVariantId: true, createdAt: true },
  });
  const stock = await getStoreVariantStock(Array.from(new Set(alerts.map((a) => a.productVariantId))));
  const site = await siteName();
  const ready: ReadyStockAlert[] = [];
  const waiting = new Map<string, WaitingStockAlerts>();
  for (const a of alerts) {
    const s = stock.get(a.productVariantId);
    if (!s) continue;
    if (s.available > 0) {
      const url = absoluteUrl(`/tienda/producto/${s.productId}`) ?? null;
      const message = stockAlertMessage({ name: a.name, label: s.label, siteName: site, url });
      const digits = toWhatsAppNumber(a.phone);
      ready.push({
        id: a.id,
        name: a.name,
        phone: a.phone,
        customerId: a.customerId,
        productId: s.productId,
        label: s.label,
        createdAt: a.createdAt,
        message,
        url,
        whatsAppHref: digits ? `https://wa.me/${digits}?text=${encodeURIComponent(message)}` : null,
      });
    } else {
      const w = waiting.get(a.productVariantId);
      if (w) w.count += 1;
      else waiting.set(a.productVariantId, { variantId: a.productVariantId, label: s.label, count: 1, oldest: a.createdAt });
    }
  }
  return { ready, waiting: Array.from(waiting.values()).sort((x, y) => y.count - x.count || x.label.localeCompare(y.label)) };
}

export async function countReadyStockAlerts() {
  return (await getStockAlertBoard()).ready.length;
}

// Envío automático (cada minuto; force = botón "Mandar ahora", sin horario).
// Marca como avisado lo que quedó registrado en WhatsApp (los reintentos de
// Meta los hace retryPendingWhatsApp).
export async function processStockAlerts(options: { now?: Date; force?: boolean } = {}): Promise<number> {
  const now = options.now ?? new Date();
  if (!(await willSendWhatsApp("AVISO_EXISTENCIA"))) return 0;
  await syncAppTimeZone();
  if (!options.force && !withinStockAlertHours(zonedClock(now).hour)) return 0;
  const { ready } = await getStockAlertBoard();
  // Los que ya se intentaron y fallaron quedan para mandarse a mano.
  const tried = new Set(
    (
      await prisma.whatsAppMessage.findMany({
        where: { dedupeKey: { in: ready.map((a) => `aviso-existencia:${a.id}`) } },
        select: { dedupeKey: true },
      })
    ).map((m) => m.dedupeKey)
  );
  const site = await siteName();
  let sent = 0;
  for (const a of ready.filter((r) => !tried.has(`aviso-existencia:${r.id}`)).slice(0, STOCK_ALERT_BATCH)) {
    // Que otro proceso no lo tome a la vez.
    const claimed = await prisma.stockAlert.updateMany({
      where: { id: a.id, ...PENDING },
      data: { notifiedAt: now, notifiedHow: "AUTOMATICO" },
    });
    if (claimed.count === 0) continue;
    const queued = await queueWhatsApp({
      kind: "AVISO_EXISTENCIA",
      dedupeKey: `aviso-existencia:${a.id}`,
      phone: a.phone,
      customerId: a.customerId,
      params: [firstName(a.name), a.label, site, a.url ?? absoluteUrl("/tienda") ?? "nuestra tienda en línea"],
    }).catch((err) => {
      console.error("[whatsapp] aviso de existencia", err);
      return null;
    });
    if (!queued || queued.status === "FALLIDO") {
      // No salió: regresa a la lista para mandarlo a mano.
      await prisma.stockAlert.update({ where: { id: a.id }, data: { notifiedAt: null, notifiedHow: null } });
      continue;
    }
    sent += 1;
  }
  return sent;
}

export async function getStockAlertResults(now = new Date()) {
  const since = new Date(now.getTime() - STOCK_ALERT_PERIOD_DAYS * 24 * 60 * 60 * 1000);
  const alerts = await prisma.stockAlert.findMany({
    where: { notifiedAt: { gte: since } },
    select: { productVariantId: true, phone: true, customerId: true, notifiedAt: true },
  });
  if (alerts.length === 0) return summarizeStockAlertResults([], []);
  const variantIds = Array.from(new Set(alerts.map((a) => a.productVariantId)));
  const phones = Array.from(new Set(alerts.map((a) => a.phone)));
  const customerIds = Array.from(new Set(alerts.map((a) => a.customerId).filter((id): id is string => !!id)));
  const [orderItems, saleItems] = await Promise.all([
    prisma.onlineOrderItem.findMany({
      where: {
        productVariantId: { in: variantIds },
        order: { phone: { in: phones }, status: { notIn: ["CANCELADO", "POR_PAGAR"] }, createdAt: { gte: since } },
      },
      select: { id: true, productVariantId: true, quantity: true, unitPrice: true, order: { select: { phone: true, createdAt: true } } },
    }),
    customerIds.length === 0
      ? Promise.resolve([])
      : prisma.saleItem.findMany({
          where: {
            productVariantId: { in: variantIds },
            sale: { customerId: { in: customerIds }, status: "COMPLETADA", createdAt: { gte: since }, onlineOrder: { is: null } },
          },
          select: { id: true, productVariantId: true, lineTotal: true, sale: { select: { customerId: true, createdAt: true } } },
        }),
  ]);
  return summarizeStockAlertResults(
    alerts.map((a) => ({ variantId: a.productVariantId, phone: a.phone, customerId: a.customerId, notifiedAt: a.notifiedAt! })),
    [
      ...orderItems.map((i) => ({
        key: `o:${i.id}`,
        variantId: i.productVariantId,
        phone: i.order.phone,
        customerId: null,
        at: i.order.createdAt,
        amount: i.unitPrice.toNumber() * i.quantity,
      })),
      ...saleItems.map((i) => ({
        key: `s:${i.id}`,
        variantId: i.productVariantId ?? "",
        phone: null,
        customerId: i.sale.customerId,
        at: i.sale.createdAt,
        amount: i.lineTotal.toNumber(),
      })),
    ],
    STOCK_ALERT_RESULT_DAYS
  );
}
