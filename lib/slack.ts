import { Prisma, type SlackConfig } from "@prisma/client";
import { prisma } from "./prisma";
import { DEFAULT_BRANCH_ID } from "./constants";
import { DEFAULT_SETTINGS } from "./settings-shared";
import { buildOrderSlackMessage, isSlackWebhookUrl, type SlackPayload } from "./slack-message";

// Avisos internos a Slack con un Incoming Webhook (Configuración → Slack).
// Hoy: un mensaje al canal cuando entra un pedido en línea
// (app/api/tienda/pedido/route.ts, después de responder al cliente).
// Si Slack falla, el pedido no se afecta: se guarda el error para verlo en
// Configuración y el aviso del POS (Pedidos en línea) sigue igual.

const SEND_TIMEOUT_MS = 8_000;

// Las pruebas e2e cambian el dominio de Slack por un simulador local.
function deliveryUrl(webhookUrl: string) {
  const base = process.env.SLACK_WEBHOOK_BASE?.trim().replace(/\/+$/, "");
  return base ? webhookUrl.replace("https://hooks.slack.com", base) : webhookUrl;
}

export async function getSlackConfig(): Promise<SlackConfig> {
  const existing = await prisma.slackConfig.findUnique({ where: { branchId: DEFAULT_BRANCH_ID } });
  if (existing) return existing;
  try {
    return await prisma.slackConfig.create({ data: { branchId: DEFAULT_BRANCH_ID } });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return prisma.slackConfig.findUniqueOrThrow({ where: { branchId: DEFAULT_BRANCH_ID } });
    }
    throw err;
  }
}

export function isSlackReady(config: SlackConfig | null): config is SlackConfig & { webhookUrl: string } {
  return !!config && config.enabled && !!config.webhookUrl && isSlackWebhookUrl(config.webhookUrl);
}

export type SlackSendResult = { ok: true } | { ok: false; error: string };

// Manda el mensaje y deja registro del resultado en slack_config.
export async function postToSlack(webhookUrl: string, payload: SlackPayload): Promise<SlackSendResult> {
  let error: string | null = null;
  try {
    const res = await fetch(deliveryUrl(webhookUrl), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
    if (!res.ok) {
      const body = (await res.text().catch(() => "")).trim().slice(0, 120);
      // Slack responde 404 no_service / 403 invalid_token si el webhook se borró.
      error =
        res.status === 404 || res.status === 403 || res.status === 410
          ? `Slack ya no reconoce esa URL (${body || res.status}). Crea el webhook otra vez y pégalo.`
          : `Slack respondió ${res.status}${body ? `: ${body}` : ""}.`;
    }
  } catch (err) {
    error = err instanceof Error && err.name === "TimeoutError" ? "Slack no respondió a tiempo." : "No se pudo conectar con Slack.";
  }
  const now = new Date();
  await prisma.slackConfig.update({
    where: { branchId: DEFAULT_BRANCH_ID },
    data: error ? { lastError: error, lastErrorAt: now } : { lastSentAt: now, lastError: null, lastErrorAt: null },
  });
  return error ? { ok: false, error } : { ok: true };
}

export async function siteNameForSlack(): Promise<string> {
  const branch = await prisma.branch.findUnique({ where: { id: DEFAULT_BRANCH_ID }, select: { publicSiteName: true } });
  return branch?.publicSiteName?.trim() || DEFAULT_SETTINGS.publicSiteName;
}

// Aviso de pedido nuevo. Sin conexión activa no hace nada.
export async function notifyOrderSlack(orderId: string): Promise<SlackSendResult | null> {
  const config = await getSlackConfig();
  if (!isSlackReady(config)) return null;
  const order = await prisma.onlineOrder.findUnique({ where: { id: orderId }, include: { items: true, onlinePayment: true } });
  if (!order) return null;
  const payload = buildOrderSlackMessage(
    {
      folio: order.folio,
      name: order.name,
      phone: order.phone,
      fulfillment: order.fulfillment,
      address: order.address,
      zoneName: order.deliveryZoneName,
      point: !!order.deliveryPoint,
      deliveryDate: order.deliveryDate,
      deliveryTime: order.deliveryTime,
      notes: order.notes,
      subtotal: order.subtotal.toNumber(),
      discount: order.discountTotal.add(order.pointsDiscount).toNumber(),
      deliveryFee: order.deliveryFee.toNumber(),
      paidOnline: order.onlinePayment?.status === "PAGADO",
      items: order.items.map((i) => ({
        productName: i.productName,
        variantName: i.variantName,
        quantity: i.quantity,
        unitPrice: i.unitPrice.toNumber(),
      })),
    },
    await siteNameForSlack(),
  );
  return postToSlack(config.webhookUrl, payload);
}
