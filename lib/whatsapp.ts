import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { Prisma, type WhatsAppConfig, type WhatsAppMessageKind, type WhatsAppMessageStatus } from "@prisma/client";
import { prisma } from "./prisma";
import { DEFAULT_BRANCH_ID } from "./constants";
import { toWhatsAppNumber } from "./utils";
import { cleanParam, renderTemplate, TEST_TEMPLATE, WHATSAPP_TEMPLATES } from "./whatsapp-templates";

// Envío automático de WhatsApp con la Cloud API de Meta.
//
// - Cada aviso se guarda primero en WhatsAppMessage (bandeja de salida) con
//   una llave `dedupeKey` única, así el mismo aviso nunca sale dos veces
//   (p. ej. si alguien da doble clic o el servidor se reinicia a medias).
// - Se intenta mandar en ese momento; si Meta o el internet fallan de forma
//   pasajera queda PENDIENTE y lib/whatsapp-scheduler.ts lo reintenta. Si
//   el error es definitivo (número sin WhatsApp, plantilla no aprobada,
//   token vencido) queda FALLIDO y la pantalla ofrece mandarlo a mano.
// - Meta avisa por webhook cuando el mensaje se entrega, se lee o falla
//   (app/api/whatsapp/webhook/route.ts → applyWebhookPayload).
//
// Sin la conexión configurada (WhatsAppConfig.enabled + token + número),
// queueWhatsApp regresa null y todo sigue como antes: links wa.me.
// Las credenciales nunca salen de aquí ni del formulario de configuración.

export const GRAPH_API_VERSION = "v23.0";
// Reintentos de un error pasajero: 1, 5, 15 y 60 minutos.
const RETRY_DELAYS_MIN = [1, 5, 15, 60];
const SEND_TIMEOUT_MS = 10_000;

function apiBase() {
  // Las pruebas e2e apuntan a un simulador local.
  return (process.env.WHATSAPP_API_BASE || "https://graph.facebook.com").replace(/\/+$/, "");
}

export async function getWhatsAppConfig(): Promise<WhatsAppConfig> {
  const existing = await prisma.whatsAppConfig.findUnique({ where: { branchId: DEFAULT_BRANCH_ID } });
  if (existing) return existing;
  try {
    return await prisma.whatsAppConfig.create({
      data: { branchId: DEFAULT_BRANCH_ID, verifyToken: randomBytes(18).toString("hex") },
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return prisma.whatsAppConfig.findUniqueOrThrow({ where: { branchId: DEFAULT_BRANCH_ID } });
    }
    throw err;
  }
}

export function isWhatsAppReady(config: WhatsAppConfig | null): config is WhatsAppConfig {
  return !!config && config.enabled && !!config.phoneNumberId?.trim() && !!config.accessToken?.trim();
}

function kindEnabled(config: WhatsAppConfig, kind: WhatsAppMessageKind) {
  switch (kind) {
    case "PEDIDO_RECIBIDO":
    case "PEDIDO_LISTO":
    case "PEDIDO_EN_CAMINO":
    case "PEDIDO_CANCELADO":
      return config.sendOrders;
    case "TARJETA":
    case "BIENVENIDA":
      return config.sendWelcome;
    case "RECORDATORIO_PET":
    case "RECORDATORIO_CAFE":
      return config.sendReminders;
    case "CUMPLEANOS_CLIENTE":
    case "CUMPLEANOS_MASCOTA":
      return config.sendBirthdays;
    case "AVISO_EXISTENCIA":
      return config.sendStockAlerts;
    case "CARRITO_PENDIENTE":
      return config.sendAbandonedCarts;
    case "ENCUESTA_PEDIDO":
      return config.sendSurveys;
    case "PRUEBA":
      return true;
  }
}

// ¿Se mandaría hoy un mensaje de este tipo? (para que la pantalla decida si
// muestra el link manual o espera el automático).
export async function willSendWhatsApp(kind: WhatsAppMessageKind) {
  const config = await getWhatsAppConfig();
  return isWhatsAppReady(config) && kindEnabled(config, kind);
}

// duplicate: ese aviso ya se había registrado antes (no se volvió a mandar).
export type QueuedWhatsApp = { id: string; status: WhatsAppMessageStatus; error: string | null; duplicate?: boolean };

export type QueueWhatsAppInput = {
  kind: WhatsAppMessageKind;
  dedupeKey: string;
  phone: string | null | undefined;
  params: string[];
  customerId?: string | null;
  onlineOrderId?: string | null;
};

// Registra el aviso y lo intenta mandar. null = no aplica (WhatsApp no
// configurado, ese tipo de aviso apagado o teléfono inválido).
export async function queueWhatsApp(input: QueueWhatsAppInput): Promise<QueuedWhatsApp | null> {
  const config = await getWhatsAppConfig();
  if (!isWhatsAppReady(config) || !kindEnabled(config, input.kind)) return null;
  const to = input.phone ? toWhatsAppNumber(input.phone) : null;
  if (!to) return null;

  const isTest = input.kind === "PRUEBA";
  const template = input.kind === "PRUEBA" ? null : WHATSAPP_TEMPLATES[input.kind];
  const params = isTest ? [] : input.params.map((p) => cleanParam(p));
  let id: string;
  try {
    const created = await prisma.whatsAppMessage.create({
      data: {
        kind: input.kind,
        dedupeKey: input.dedupeKey,
        phone: to,
        customerId: input.customerId ?? null,
        onlineOrderId: input.onlineOrderId ?? null,
        template: template?.name ?? TEST_TEMPLATE.name,
        params,
        preview: template ? renderTemplate(template.body, params) : TEST_TEMPLATE.preview,
      },
    });
    id = created.id;
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      // Ya se había registrado este mismo aviso: no se repite.
      const existing = await prisma.whatsAppMessage.findUnique({ where: { dedupeKey: input.dedupeKey } });
      return existing ? { id: existing.id, status: existing.status, error: existing.error, duplicate: true } : null;
    }
    throw err;
  }
  return deliverWhatsApp(id, config);
}

type GraphError = { message?: string; code?: number; title?: string; error_data?: { details?: string } };

// Errores de Meta en palabras de la tienda.
export function describeWhatsAppError(error: GraphError | undefined, httpStatus?: number): string {
  const code = error?.code;
  const detail = error?.error_data?.details || error?.message || error?.title || "";
  switch (code) {
    case 190:
      return "El token de Meta no es válido o ya venció: genera uno nuevo y pégalo en Configuración → WhatsApp.";
    case 131026:
      return "Ese número no tiene WhatsApp o no puede recibir mensajes.";
    case 131049:
      return "Meta no lo entregó para no saturar al cliente con mensajes de marketing; se puede mandar a mano.";
    case 131047:
      return "Pasaron más de 24 horas desde que el cliente escribió; hace falta una plantilla.";
    case 132000:
      return "La plantilla en Meta tiene otro número de variables.";
    case 132001:
      return "La plantilla no existe o todavía no está aprobada en Meta en español (México).";
    case 132015:
    case 132016:
      return "Meta pausó o desactivó esta plantilla.";
    case 133010:
      return "El número de la tienda todavía no está registrado en la API de WhatsApp.";
    case 131030:
      return "Ese número no está en la lista de prueba de Meta (la cuenta sigue en modo de prueba).";
    case 368:
    case 131031:
      return "Meta bloqueó temporalmente la cuenta de WhatsApp; revisa el Administrador de WhatsApp.";
  }
  if (httpStatus === 401) return "Meta rechazó el token de acceso.";
  if (detail) return code ? `${detail} (código ${code})` : detail;
  return httpStatus ? `Meta respondió con error ${httpStatus}.` : "No se pudo conectar con WhatsApp.";
}

// Errores que vale la pena reintentar: límites de velocidad, fallas de
// Meta o de la red.
function isRetryable(httpStatus: number | null, code: number | undefined) {
  if (code !== undefined && [4, 80007, 130429, 131000, 131016, 131048, 131056, 133004].includes(code)) return true;
  return httpStatus === null || httpStatus === 429 || httpStatus >= 500;
}

export async function deliverWhatsApp(id: string, knownConfig?: WhatsAppConfig): Promise<QueuedWhatsApp> {
  const now = new Date();
  // Se "aparta" el mensaje (lease de 2 min) para que el reintento de fondo
  // no lo mande al mismo tiempo.
  const claimed = await prisma.whatsAppMessage.updateMany({
    where: { id, status: "PENDIENTE", OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: now } }] },
    data: { attempts: { increment: 1 }, nextAttemptAt: new Date(now.getTime() + 2 * 60_000) },
  });
  const message = await prisma.whatsAppMessage.findUniqueOrThrow({ where: { id } });
  if (claimed.count === 0) return { id, status: message.status, error: message.error };

  const config = knownConfig ?? (await getWhatsAppConfig());
  if (!isWhatsAppReady(config)) {
    const updated = await prisma.whatsAppMessage.update({
      where: { id },
      data: { status: "FALLIDO", error: "WhatsApp se desconectó en Configuración.", nextAttemptAt: null },
    });
    return { id, status: updated.status, error: updated.error };
  }

  const isTest = message.kind === "PRUEBA";
  const payload = {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: message.phone,
    type: "template",
    template: {
      name: message.template,
      language: { code: isTest ? TEST_TEMPLATE.language : config.language || "es_MX" },
      ...(message.params.length > 0
        ? { components: [{ type: "body", parameters: message.params.map((text) => ({ type: "text", text })) }] }
        : {}),
    },
  };

  let httpStatus: number | null = null;
  let graphError: GraphError | undefined;
  try {
    const res = await fetch(`${apiBase()}/${GRAPH_API_VERSION}/${encodeURIComponent(config.phoneNumberId!.trim())}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${config.accessToken!.trim()}`, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
    httpStatus = res.status;
    const json = (await res.json().catch(() => null)) as { messages?: { id?: string }[]; error?: GraphError } | null;
    const waMessageId = json?.messages?.[0]?.id;
    if (res.ok && waMessageId) {
      const updated = await prisma.whatsAppMessage.update({
        where: { id },
        data: { status: "ENVIADO", waMessageId, sentAt: new Date(), error: null, nextAttemptAt: null },
      });
      return { id, status: updated.status, error: null };
    }
    graphError = json?.error;
  } catch {
    httpStatus = null; // sin conexión o tiempo agotado
  }

  const error = httpStatus === null ? "No hubo conexión con WhatsApp (se reintenta solo)." : describeWhatsAppError(graphError, httpStatus);
  const retry = isRetryable(httpStatus, graphError?.code) && message.attempts + 1 <= RETRY_DELAYS_MIN.length;
  const updated = await prisma.whatsAppMessage.update({
    where: { id },
    data: retry
      ? { error, nextAttemptAt: new Date(Date.now() + RETRY_DELAYS_MIN[message.attempts] * 60_000) }
      : { status: "FALLIDO", error, nextAttemptAt: null },
  });
  return { id, status: updated.status, error: updated.error };
}

// Reintento de fondo (lib/whatsapp-scheduler.ts).
export async function retryPendingWhatsApp(now: Date = new Date()): Promise<number> {
  const config = await getWhatsAppConfig();
  if (!isWhatsAppReady(config)) return 0;
  const pending = await prisma.whatsAppMessage.findMany({
    where: {
      status: "PENDIENTE",
      OR: [{ nextAttemptAt: { lte: now } }, { nextAttemptAt: null, createdAt: { lte: new Date(now.getTime() - 60_000) } }],
    },
    orderBy: { createdAt: "asc" },
    take: 25,
    select: { id: true },
  });
  for (const { id } of pending) await deliverWhatsApp(id, config);
  return pending.length;
}

// ── Webhook de Meta ────────────────────────────────────────────────────

export function verifyWebhookSignature(rawBody: string, signatureHeader: string | null, appSecret: string): boolean {
  if (!signatureHeader?.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", appSecret).update(rawBody, "utf8").digest();
  const given = Buffer.from(signatureHeader.slice("sha256=".length), "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

const STATUS_RANK: Record<WhatsAppMessageStatus, number> = { PENDIENTE: 0, ENVIADO: 1, ENTREGADO: 2, LEIDO: 3, FALLIDO: 4 };
const WEBHOOK_STATUS: Record<string, WhatsAppMessageStatus> = {
  sent: "ENVIADO",
  delivered: "ENTREGADO",
  read: "LEIDO",
  failed: "FALLIDO",
};

type WebhookPayload = {
  entry?: {
    changes?: {
      value?: { statuses?: { id?: string; status?: string; errors?: GraphError[] }[] };
    }[];
  }[];
};

// Actualiza el estado de los mensajes (entregado, leído, falló). Los
// mensajes que escriben los clientes se contestan desde la app del celular.
export async function applyWebhookPayload(payload: WebhookPayload): Promise<number> {
  let updated = 0;
  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      for (const s of change.value?.statuses ?? []) {
        const next = s.status ? WEBHOOK_STATUS[s.status] : undefined;
        if (!s.id || !next) continue;
        const message = await prisma.whatsAppMessage.findUnique({ where: { waMessageId: s.id } });
        if (!message) continue;
        // Solo avanza (un "entregado" tardío no pisa un "leído").
        if (message.status === "FALLIDO" || (next !== "FALLIDO" && STATUS_RANK[next] <= STATUS_RANK[message.status])) continue;
        await prisma.whatsAppMessage.update({
          where: { id: message.id },
          data: { status: next, error: next === "FALLIDO" ? describeWhatsAppError(s.errors?.[0]) : message.error },
        });
        updated += 1;
      }
    }
  }
  return updated;
}
