import "server-only";
import { headers } from "next/headers";
import { prisma } from "./prisma";
import { normalizePhoneMx } from "./validation";
import { getSignedInCustomer } from "./customer-account";
import { getSlackConfig, isSlackReady, postToSlack, siteNameForSlack } from "./slack";
import { buildFeedbackSlackMessage } from "./slack-message";
import { cleanFeedbackInput, isFeedbackKind, isFeedbackStatus, isFeedbackTopic, type FeedbackStatus } from "./feedback-shared";

// Buzón de quejas y sugerencias. El cliente escribe desde /tienda/buzon
// (app/api/tienda/buzon); se atiende en Clientes → Buzón. Guía:
// docs/buzon.md.

export class FeedbackError extends Error {}

const WINDOW_MS = 60 * 60 * 1000;
const MAX_PER_IP = 5;
const MAX_TOTAL = 100;
const perIp = new Map<string, number[]>();
let total: number[] = [];

async function takeSlot() {
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const now = Date.now();
  const mine = (perIp.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  total = total.filter((t) => now - t < WINDOW_MS);
  if (mine.length >= MAX_PER_IP || total.length >= MAX_TOTAL) {
    throw new FeedbackError("Recibimos varios mensajes seguidos. Intenta más tarde o escríbenos por WhatsApp.");
  }
  mine.push(now);
  total.push(now);
  perIp.set(ip, mine);
  if (perIp.size > 5000) perIp.clear();
}

// Devuelve el id guardado (null si fue un bot).
export async function createFeedback(raw: Record<string, unknown>): Promise<string | null> {
  let input;
  let phone: string | null;
  try {
    input = cleanFeedbackInput(raw);
    phone = normalizePhoneMx(input.phone, "Tu WhatsApp");
  } catch (err) {
    throw new FeedbackError(err instanceof Error ? err.message : "Revisa tu mensaje.");
  }
  // Bot: se responde como si nada.
  if (input.honeypot) return null;
  await takeSlot();

  // Se liga al cliente: el de la sesión de la tienda o el del mismo teléfono.
  const signedIn = await getSignedInCustomer();
  const customerId =
    signedIn?.id ?? (phone ? (await prisma.customer.findUnique({ where: { phone }, select: { id: true } }))?.id : null) ?? null;

  const created = await prisma.feedback.create({
    data: {
      kind: input.kind,
      topic: input.topic,
      message: input.message,
      name: input.name ?? signedIn?.name ?? null,
      phone: phone ?? null,
      orderFolio: input.orderFolio,
      customerId,
    },
    select: { id: true },
  });
  return created.id;
}

// Aviso al canal de Slack (si está conectado), como los pedidos nuevos.
export async function notifyFeedbackSlack(id: string) {
  const config = await getSlackConfig();
  if (!isSlackReady(config)) return null;
  const item = await prisma.feedback.findUnique({ where: { id } });
  if (!item || !isFeedbackKind(item.kind) || !isFeedbackTopic(item.topic)) return null;
  return postToSlack(config.webhookUrl, buildFeedbackSlackMessage({ ...item, kind: item.kind, topic: item.topic }, await siteNameForSlack()));
}

export type FeedbackFilter = FeedbackStatus | "ABIERTOS" | "TODOS";

export async function listFeedback(filter: FeedbackFilter) {
  const where =
    filter === "TODOS" ? {} : filter === "ABIERTOS" ? { status: { not: "RESUELTO" } } : { status: filter };
  const [items, all] = await Promise.all([
    prisma.feedback.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 200,
      include: { customer: { select: { id: true, name: true } } },
    }),
    prisma.feedback.findMany({ select: { status: true, kind: true } }),
  ]);
  const attendedIds = [...new Set(items.map((i) => i.attendedById).filter((v): v is string => !!v))];
  const attendants = attendedIds.length
    ? new Map((await prisma.employee.findMany({ where: { id: { in: attendedIds } }, select: { id: true, name: true } })).map((e) => [e.id, e.name]))
    : new Map<string, string>();
  return {
    items: items.flatMap((i) => {
      const { kind, topic, status } = i;
      if (!isFeedbackKind(kind) || !isFeedbackTopic(topic) || !isFeedbackStatus(status)) return [];
      return [{ ...i, kind, topic, status, attendedByName: i.attendedById ? (attendants.get(i.attendedById) ?? null) : null }];
    }),
    all,
  };
}

// Para el Resumen de Administración.
export async function countOpenFeedback() {
  const [fresh, complaints] = await Promise.all([
    prisma.feedback.count({ where: { status: "NUEVO" } }),
    prisma.feedback.count({ where: { status: { not: "RESUELTO" }, kind: "QUEJA" } }),
  ]);
  return { fresh, complaints };
}
