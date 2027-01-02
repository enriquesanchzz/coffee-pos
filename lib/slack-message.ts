import { formatDeliveryDate, formatTimeSlot } from "./delivery-schedule-shared";
import { formatCurrency } from "./utils";
import { onlineOrderTotal } from "./online-order-price";
import { FEEDBACK_KINDS, FEEDBACK_TOPICS, type FeedbackKind, type FeedbackTopic } from "./feedback-shared";

// Mensaje de Slack de un pedido en línea nuevo (lib/slack.ts lo manda).
// Puro, para probarlo sin red ni base de datos.

// Formato de un Incoming Webhook: https://hooks.slack.com/services/T…/B…/…
export const SLACK_WEBHOOK_PATTERN = /^https:\/\/hooks\.slack\.com\/services\/[A-Z0-9]+\/[A-Z0-9]+\/[A-Za-z0-9]+$/;

export function isSlackWebhookUrl(url: string): boolean {
  return SLACK_WEBHOOK_PATTERN.test(url.trim());
}

// Variantes que no dicen nada ("Única", "Único"): no se repiten en el aviso.
const PLAIN_VARIANTS = new Set(["unica", "unico", "default", "estandar"]);

function isPlainVariant(name: string) {
  const key = name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase();
  return !key || PLAIN_VARIANTS.has(key);
}

// Slack interpreta &, < y > en mrkdwn: se escapan para que un nombre o una
// nota del cliente no formen links ni menciones (<!channel>).
export function slackEscape(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// "3312345678" → "33 1234 5678"; otro formato se deja como vino.
export function formatPhoneMx(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return digits.length === 10 ? `${digits.slice(0, 2)} ${digits.slice(2, 6)} ${digits.slice(6)}` : phone.trim();
}

export type SlackOrderInput = {
  folio: string;
  name: string;
  phone: string;
  fulfillment: "RECOGER" | "ENVIO";
  address: string | null;
  // Zona de envío (Administración → Envíos); opcional en pedidos viejos.
  zoneName?: string | null;
  // En un punto de entrega (la dirección ya lo dice), y cuándo.
  point?: boolean;
  deliveryDate?: string | null;
  deliveryTime?: string | null;
  notes: string | null;
  subtotal: number;
  // Lo que descontó su cupón; no toca el envío.
  discount?: number;
  deliveryFee: number;
  // Ya pagó con Clip (lib/online-payments.ts).
  paidOnline?: boolean;
  items: { productName: string; variantName: string; quantity: number; unitPrice: number }[];
};

export type SlackPayload = {
  text: string;
  blocks: { type: string; text?: { type: string; text: string }; elements?: { type: string; text: string }[] }[];
};

const section = (text: string) => ({ type: "section", text: { type: "mrkdwn", text } });

export function buildOrderSlackMessage(order: SlackOrderInput, siteName: string): SlackPayload {
  const discount = order.discount ?? 0;
  const total = onlineOrderTotal({ ...order, discountTotal: discount });
  const totalText = formatCurrency(total);
  const when = order.deliveryDate
    ? `${formatDeliveryDate(order.deliveryDate)}${order.deliveryTime ? `, de ${formatTimeSlot(order.deliveryTime)}` : ""}`
    : "";
  const delivery =
    order.fulfillment === "ENVIO"
      ? `${order.point ? "Envío" : "Envío a domicilio"}${order.zoneName?.trim() ? ` · ${slackEscape(order.zoneName.trim())}` : ""}${order.address?.trim() ? `\n${slackEscape(order.address.trim())}` : ""}${when ? `\n${when}` : ""}`
      : "Recoger en tienda";

  const lines = order.items.map((item) => {
    const variant = isPlainVariant(item.variantName) ? "" : ` (${slackEscape(item.variantName.trim())})`;
    return `• ${item.quantity} × ${slackEscape(item.productName.trim())}${variant} — ${formatCurrency(item.unitPrice * item.quantity)}`;
  });
  const steps = [
    ...(discount > 0 ? [`Descuento −${formatCurrency(discount)}`] : []),
    ...(order.deliveryFee > 0 ? [`Envío ${formatCurrency(order.deliveryFee)}`] : []),
  ];
  const amounts = [...(steps.length > 0 ? [`Subtotal ${formatCurrency(order.subtotal)}`] : []), ...steps, `*Total ${totalText}*`].join(" · ");

  const paidText = order.paidOnline ? "\n:white_check_mark: *Pagado en línea*" : "";

  const blocks: SlackPayload["blocks"] = [
    section(`:shopping_bags: *Pedido nuevo ${slackEscape(order.folio)}* — ${totalText}`),
    section(
      `*Cliente:* ${slackEscape(order.name.trim())} · ${slackEscape(formatPhoneMx(order.phone))}\n*Entrega:* ${delivery}`,
    ),
    section(`*Artículos*\n${lines.join("\n")}\n${amounts}${paidText}`),
  ];
  if (order.notes?.trim()) blocks.push(section(`*Notas:* ${slackEscape(order.notes.trim())}`));
  blocks.push({ type: "context", elements: [{ type: "mrkdwn", text: `${slackEscape(siteName)} · se atiende en Pedidos en línea del POS` }] });

  // `text` es lo que sale en la notificación del celular.
  return { text: `Pedido nuevo ${slackEscape(order.folio)} — ${totalText}${order.paidOnline ? " · pagado en línea" : ""} (${slackEscape(order.name.trim())})`, blocks };
}

export function buildTestSlackMessage(siteName: string): SlackPayload {
  return {
    text: `Prueba de conexión de ${siteName}`,
    blocks: [section(`:white_check_mark: *Prueba de conexión.* Aquí llegarán los pedidos en línea de ${slackEscape(siteName)}.`)],
  };
}

// Buzón de quejas y sugerencias (lib/feedback.ts).
export function buildFeedbackSlackMessage(
  item: {
    kind: FeedbackKind;
    topic: FeedbackTopic;
    message: string;
    name: string | null;
    phone: string | null;
    orderFolio: string | null;
  },
  siteName: string,
): SlackPayload {
  const kind = FEEDBACK_KINDS[item.kind];
  const icon = item.kind === "QUEJA" ? ":warning:" : item.kind === "SUGERENCIA" ? ":bulb:" : ":tada:";
  const who = item.name?.trim() ? slackEscape(item.name.trim()) : "Anónimo";
  const contact = item.phone ? ` · ${formatPhoneMx(item.phone)}` : " · no dejó contacto";
  const message = item.message.length > 600 ? `${item.message.slice(0, 600)}…` : item.message;
  const blocks: SlackPayload["blocks"] = [
    section(`${icon} *${kind} en el buzón* — ${FEEDBACK_TOPICS[item.topic]}`),
    section(`*${who}*${contact}${item.orderFolio ? ` · pedido ${slackEscape(item.orderFolio)}` : ""}`),
    section(`>${slackEscape(message).replace(/\n/g, "\n>")}`),
    { type: "context", elements: [{ type: "mrkdwn", text: `${slackEscape(siteName)} · se atiende en Clientes → Buzón` }] },
  ];
  return { text: `${kind} en el buzón (${FEEDBACK_TOPICS[item.topic]}) — ${who}`, blocks };
}
