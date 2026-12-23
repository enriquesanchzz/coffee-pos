import { formatCurrency } from "./utils";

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
  notes: string | null;
  subtotal: number;
  deliveryFee: number;
  items: { productName: string; variantName: string; quantity: number; unitPrice: number }[];
};

export type SlackPayload = {
  text: string;
  blocks: { type: string; text?: { type: string; text: string }; elements?: { type: string; text: string }[] }[];
};

const section = (text: string) => ({ type: "section", text: { type: "mrkdwn", text } });

export function buildOrderSlackMessage(order: SlackOrderInput, siteName: string): SlackPayload {
  const total = order.subtotal + order.deliveryFee;
  const totalText = formatCurrency(total);
  const delivery =
    order.fulfillment === "ENVIO"
      ? `Envío a domicilio${order.zoneName?.trim() ? ` · ${slackEscape(order.zoneName.trim())}` : ""}${order.address?.trim() ? `\n${slackEscape(order.address.trim())}` : ""}`
      : "Recoger en tienda";

  const lines = order.items.map((item) => {
    const variant = isPlainVariant(item.variantName) ? "" : ` (${slackEscape(item.variantName.trim())})`;
    return `• ${item.quantity} × ${slackEscape(item.productName.trim())}${variant} — ${formatCurrency(item.unitPrice * item.quantity)}`;
  });
  const amounts =
    order.deliveryFee > 0
      ? `Subtotal ${formatCurrency(order.subtotal)} · Envío ${formatCurrency(order.deliveryFee)} · *Total ${totalText}*`
      : `*Total ${totalText}*`;

  const blocks: SlackPayload["blocks"] = [
    section(`:shopping_bags: *Pedido nuevo ${slackEscape(order.folio)}* — ${totalText}`),
    section(
      `*Cliente:* ${slackEscape(order.name.trim())} · ${slackEscape(formatPhoneMx(order.phone))}\n*Entrega:* ${delivery}`,
    ),
    section(`*Artículos*\n${lines.join("\n")}\n${amounts}`),
  ];
  if (order.notes?.trim()) blocks.push(section(`*Notas:* ${slackEscape(order.notes.trim())}`));
  blocks.push({ type: "context", elements: [{ type: "mrkdwn", text: `${slackEscape(siteName)} · se atiende en Pedidos en línea del POS` }] });

  // `text` es lo que sale en la notificación del celular.
  return { text: `Pedido nuevo ${slackEscape(order.folio)} — ${totalText} (${slackEscape(order.name.trim())})`, blocks };
}

export function buildTestSlackMessage(siteName: string): SlackPayload {
  return {
    text: `Prueba de conexión de ${siteName}`,
    blocks: [section(`:white_check_mark: *Prueba de conexión.* Aquí llegarán los pedidos en línea de ${slackEscape(siteName)}.`)],
  };
}
