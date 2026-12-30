import "server-only";
import { headers } from "next/headers";
import { Prisma } from "@prisma/client";
import { onlineOrderTotal } from "./online-order-price";
import { prisma } from "./prisma";
import { DEFAULT_BRANCH_ID } from "./constants";
import { normalizePhoneMx } from "./validation";
import { toWhatsAppNumber } from "./utils";
import { absoluteUrl } from "./public-site";
import { DEFAULT_SETTINGS } from "./settings-shared";
import { getStoreVariants, variantLabel } from "./online-store";
import { getSignedInCustomer } from "./customer-account";
import { queueWhatsApp, willSendWhatsApp } from "./whatsapp";
import { syncAppTimeZone } from "./settings";
import { zonedClock } from "./time";
import {
  ABANDON_AFTER_HOURS,
  ABANDON_MAX_DAYS,
  CART_BATCH,
  CART_PERIOD_DAYS,
  CART_RESULT_DAYS,
  cartFirstName,
  cartItemsPhrase,
  cartReminderMessage,
  cleanCartLines,
  summarizeCartResults,
  withinCartHours,
  type CartLine,
} from "./saved-carts-shared";
import { storeOpenNow } from "./store-launch";

// Carritos sin terminar de la tienda en línea. El carrito vive en el
// navegador; al llegar a "Revisar pedido" con nombre y teléfono se guarda
// aquí (POST /api/tienda/carrito). Si en 3 h no hay pedido con ese teléfono:
//   - a quien aceptó WhatsApp y con "Carritos sin terminar" encendido
//     (Administración → WhatsApp), le llega un recordatorio solo
//     (processAbandonedCarts, cada minuto desde lib/whatsapp-scheduler.ts);
//   - los demás quedan en Clientes → Carritos para recordarles a mano.
// El link /tienda/carrito?recuperar=<token> le devuelve su carrito.
// Guía: docs/carritos-abandonados.md.

export class SavedCartError extends Error {}

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const MAX_PER_IP = 30;
const perIp = new Map<string, number[]>();

async function takeSlot() {
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const now = Date.now();
  const mine = (perIp.get(ip) ?? []).filter((t) => now - t < HOUR);
  if (mine.length >= MAX_PER_IP) throw new SavedCartError("Demasiadas solicitudes. Intenta más tarde.");
  mine.push(now);
  perIp.set(ip, mine);
  if (perIp.size > 5000) perIp.clear();
}

const OPEN = { orderedAt: null, dismissedAt: null, remindedAt: null } as const;

function cleanName(value: unknown) {
  const name = typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
  return name.length >= 2 && name.length <= 80 ? name : null;
}

// Guarda (o actualiza) el carrito abierto de ese teléfono. Sin datos válidos
// no hace nada: es un respaldo, no debe estorbar al cliente.
export async function saveCart(raw: Record<string, unknown>) {
  const name = cleanName(raw.name);
  let phone: string | null = null;
  try {
    phone = normalizePhoneMx(typeof raw.phone === "string" ? raw.phone : "");
  } catch {
    phone = null;
  }
  const lines = cleanCartLines(raw.lines);
  if (!name || !phone || lines.length === 0) return;
  if (typeof raw.website === "string" && raw.website.trim()) return;

  const branch = await prisma.branch.findUnique({ where: { id: DEFAULT_BRANCH_ID }, select: { onlineStoreEnabled: true, storeLaunchAt: true } });
  if (!branch || !storeOpenNow(branch)) return;
  await takeSlot();

  const variants = new Map((await getStoreVariants(lines.map((l) => l.variantId))).map((v) => [v.id, v]));
  const kept = lines.filter((l) => variants.has(l.variantId));
  if (kept.length === 0) return;
  const subtotal = kept.reduce((sum, l) => sum + variants.get(l.variantId)!.price * l.quantity, 0);

  const signedIn = await getSignedInCustomer();
  const customerId =
    signedIn?.id ?? (await prisma.customer.findUnique({ where: { phone }, select: { id: true } }))?.id ?? null;

  const open = await prisma.savedCart.findFirst({ where: { phone, ...OPEN }, orderBy: { updatedAt: "desc" }, select: { id: true } });
  const data = { name, customerId, lines: kept as unknown as Prisma.InputJsonValue, subtotal };
  if (open) await prisma.savedCart.update({ where: { id: open.id }, data });
  else await prisma.savedCart.create({ data: { ...data, phone } });
}

// Al hacer un pedido: sus carritos guardados quedan como pedidos.
export async function markCartsOrdered(rawPhone: unknown, at = new Date()) {
  let phone: string | null = null;
  try {
    phone = normalizePhoneMx(typeof rawPhone === "string" ? rawPhone : "");
  } catch {
    return;
  }
  if (!phone) return;
  await prisma.savedCart.updateMany({ where: { phone, orderedAt: null, dismissedAt: null }, data: { orderedAt: at } });
}

// Para el link de recuperar (públicamente solo con el token, no adivinable).
export async function getSavedCartLines(token: string): Promise<CartLine[]> {
  if (!/^[a-z0-9]{10,40}$/.test(token)) return [];
  const cart = await prisma.savedCart.findUnique({ where: { token }, select: { lines: true, createdAt: true } });
  if (!cart || Date.now() - cart.createdAt.getTime() > 60 * DAY) return [];
  return cleanCartLines(cart.lines);
}

export type AbandonedCart = {
  id: string;
  name: string;
  phone: string;
  customerId: string | null;
  optedIn: boolean;
  updatedAt: Date;
  items: { label: string; quantity: number; available: number }[];
  subtotal: number;
  url: string;
  itemsPhrase: string;
  message: string;
  whatsAppHref: string | null;
};

async function siteName() {
  const branch = await prisma.branch.findUnique({ where: { id: DEFAULT_BRANCH_ID }, select: { publicSiteName: true } });
  return branch?.publicSiteName?.trim() || DEFAULT_SETTINGS.publicSiteName;
}

export function recoverUrl(token: string) {
  const path = `/tienda/carrito?recuperar=${token}`;
  return absoluteUrl(path) ?? path;
}

// Abiertos, de hace más de 3 h y menos de 7 días, con algo que aún se vende.
export async function getAbandonedCarts(now = new Date()): Promise<AbandonedCart[]> {
  const carts = await prisma.savedCart.findMany({
    where: {
      ...OPEN,
      updatedAt: { lte: new Date(now.getTime() - ABANDON_AFTER_HOURS * HOUR), gte: new Date(now.getTime() - ABANDON_MAX_DAYS * DAY) },
    },
    orderBy: { updatedAt: "desc" },
    take: 500,
    include: { customer: { select: { whatsappOptInAt: true } } },
  });
  if (carts.length === 0) return [];
  const allLines = new Map(carts.map((c) => [c.id, cleanCartLines(c.lines)]));
  const variants = new Map(
    (await getStoreVariants(Array.from(new Set([...allLines.values()].flat().map((l) => l.variantId))))).map((v) => [v.id, v])
  );
  const site = await siteName();
  const result: AbandonedCart[] = [];
  for (const c of carts) {
    const items = (allLines.get(c.id) ?? [])
      .map((l) => ({ line: l, v: variants.get(l.variantId) }))
      .filter((i): i is { line: CartLine; v: NonNullable<typeof i.v> } => !!i.v)
      .map((i) => ({ label: variantLabel(i.v.productName, i.v.variantName), quantity: i.line.quantity, available: i.v.available, price: i.v.price }));
    if (items.length === 0) continue;
    const url = recoverUrl(c.token);
    const itemsPhrase = cartItemsPhrase(items.map((i) => i.label));
    const message = cartReminderMessage({ name: c.name, items: itemsPhrase, siteName: site, url });
    const digits = toWhatsAppNumber(c.phone);
    result.push({
      id: c.id,
      name: c.name,
      phone: c.phone,
      customerId: c.customerId,
      optedIn: !!c.customer?.whatsappOptInAt,
      updatedAt: c.updatedAt,
      items: items.map(({ label, quantity, available }) => ({ label, quantity, available })),
      subtotal: Math.round(items.reduce((s, i) => s + i.price * i.quantity, 0) * 100) / 100,
      url,
      itemsPhrase,
      message,
      whatsAppHref: digits ? `https://wa.me/${digits}?text=${encodeURIComponent(message)}` : null,
    });
  }
  return result;
}

const dedupeKey = (id: string) => `carrito-pendiente:${id}`;

// Recordatorio automático (cada minuto; force = botón "Mandar ahora", sin
// horario). Solo a clientes que aceptaron WhatsApp; un intento por carrito.
export async function processAbandonedCarts(options: { now?: Date; force?: boolean } = {}): Promise<number> {
  const now = options.now ?? new Date();
  if (!(await willSendWhatsApp("CARRITO_PENDIENTE"))) return 0;
  await syncAppTimeZone();
  if (!options.force && !withinCartHours(zonedClock(now).hour)) return 0;
  const candidates = (await getAbandonedCarts(now)).filter((c) => c.optedIn);
  if (candidates.length === 0) return 0;
  const tried = new Set(
    (
      await prisma.whatsAppMessage.findMany({
        where: { dedupeKey: { in: candidates.map((c) => dedupeKey(c.id)) } },
        select: { dedupeKey: true },
      })
    ).map((m) => m.dedupeKey)
  );
  const site = await siteName();
  let sent = 0;
  for (const c of candidates.filter((x) => !tried.has(dedupeKey(x.id))).slice(0, CART_BATCH)) {
    const claimed = await prisma.savedCart.updateMany({ where: { id: c.id, ...OPEN }, data: { remindedAt: now, remindedHow: "AUTOMATICO" } });
    if (claimed.count === 0) continue;
    const queued = await queueWhatsApp({
      kind: "CARRITO_PENDIENTE",
      dedupeKey: dedupeKey(c.id),
      phone: c.phone,
      customerId: c.customerId,
      params: [cartFirstName(c.name), c.itemsPhrase, site, c.url],
    }).catch((err) => {
      console.error("[whatsapp] carrito pendiente", err);
      return null;
    });
    if (!queued || queued.status === "FALLIDO") {
      await prisma.savedCart.update({ where: { id: c.id }, data: { remindedAt: null, remindedHow: null } });
      continue;
    }
    sent += 1;
  }
  return sent;
}

export async function getCartResults(now = new Date()) {
  const since = new Date(now.getTime() - CART_PERIOD_DAYS * DAY);
  const carts = await prisma.savedCart.findMany({ where: { remindedAt: { gte: since } }, select: { phone: true, remindedAt: true } });
  if (carts.length === 0) return summarizeCartResults([], []);
  const orders = await prisma.onlineOrder.findMany({
    where: { kind: "PEDIDO", phone: { in: Array.from(new Set(carts.map((c) => c.phone))) }, status: { notIn: ["CANCELADO", "POR_PAGAR"] }, createdAt: { gte: since } },
    select: { id: true, phone: true, createdAt: true, subtotal: true, discountTotal: true, pointsDiscount: true, deliveryFee: true },
  });
  return summarizeCartResults(
    carts.map((c) => ({ phone: c.phone, remindedAt: c.remindedAt! })),
    orders.map((o) => ({ id: o.id, phone: o.phone, at: o.createdAt, total: onlineOrderTotal(o) })),
    CART_RESULT_DAYS
  );
}
