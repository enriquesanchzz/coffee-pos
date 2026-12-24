// Buzón de quejas y sugerencias (tienda en línea → /tienda/buzon; se
// atiende en Clientes → Buzón). Reglas puras: validación del formulario,
// etiquetas y el mensaje de respuesta por WhatsApp.

export const FEEDBACK_PUBLIC_HREF = "/tienda/buzon";
export const FEEDBACK_HREF = "/clientes/buzon";
export const FEEDBACK_MESSAGE_MIN = 10;
export const FEEDBACK_MESSAGE_MAX = 1000;
export const FEEDBACK_NOTE_MAX = 500;

export const FEEDBACK_KINDS = {
  QUEJA: "Queja",
  SUGERENCIA: "Sugerencia",
  FELICITACION: "Felicitación",
} as const;
export type FeedbackKind = keyof typeof FEEDBACK_KINDS;

export const FEEDBACK_TOPICS = {
  TIENDA_EN_LINEA: "Tienda en línea",
  CAFETERIA: "Cafetería",
  PET_SHOP: "Pet shop",
  ENTREGA: "Entrega o recolección",
  ATENCION: "Atención del personal",
  OTRO: "Otro",
} as const;
export type FeedbackTopic = keyof typeof FEEDBACK_TOPICS;

export const FEEDBACK_STATUSES = {
  NUEVO: "Nuevo",
  EN_PROCESO: "En proceso",
  RESUELTO: "Resuelto",
} as const;
export type FeedbackStatus = keyof typeof FEEDBACK_STATUSES;

export const isFeedbackKind = (v: unknown): v is FeedbackKind => typeof v === "string" && v in FEEDBACK_KINDS;
export const isFeedbackTopic = (v: unknown): v is FeedbackTopic => typeof v === "string" && v in FEEDBACK_TOPICS;
export const isFeedbackStatus = (v: unknown): v is FeedbackStatus => typeof v === "string" && v in FEEDBACK_STATUSES;

export type FeedbackCleanInput = {
  kind: FeedbackKind;
  topic: FeedbackTopic;
  message: string;
  name: string | null;
  // Sin normalizar: lo valida el servidor (normalizePhoneMx).
  phone: string;
  orderFolio: string | null;
  honeypot: boolean;
};

const oneLine = (v: unknown, max: number) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "");

export function cleanFeedbackInput(raw: Record<string, unknown>): FeedbackCleanInput {
  if (!isFeedbackKind(raw.kind)) throw new Error("Elige si es queja, sugerencia o felicitación.");
  if (!isFeedbackTopic(raw.topic)) throw new Error("Elige de qué se trata.");
  const message = typeof raw.message === "string" ? raw.message.trim().replace(/\n{3,}/g, "\n\n") : "";
  if (message.length < FEEDBACK_MESSAGE_MIN) throw new Error("Cuéntanos un poco más (al menos 10 letras).");
  if (message.length > FEEDBACK_MESSAGE_MAX) throw new Error(`Tu mensaje es muy largo (máximo ${FEEDBACK_MESSAGE_MAX} letras).`);
  const name = oneLine(raw.name, 61);
  if (name.length > 60) throw new Error("Tu nombre es demasiado largo.");
  const phone = typeof raw.phone === "string" ? raw.phone.trim() : "";
  if (phone && name.length < 2) throw new Error("Escribe tu nombre para poder responderte.");
  const folio = oneLine(raw.orderFolio, 21).toUpperCase();
  if (folio.length > 20 || (folio && !/^[A-Z0-9-]+$/.test(folio))) throw new Error("Revisa el número de pedido.");
  const honeypot = typeof raw.website === "string" && raw.website.trim() !== "";
  return {
    kind: raw.kind,
    topic: raw.topic,
    message,
    name: name || null,
    phone,
    orderFolio: folio || null,
    honeypot,
  };
}

// Texto para responder por WhatsApp desde Clientes → Buzón.
export function feedbackReplyText(item: { kind: FeedbackKind; name: string | null }, siteName: string) {
  const first = item.name?.trim().split(/\s+/)[0];
  const hello = first ? `Hola ${first}` : "Hola";
  const what =
    item.kind === "QUEJA"
      ? "tu queja en nuestro buzón. Lamentamos lo que pasó"
      : item.kind === "SUGERENCIA"
        ? "tu sugerencia en nuestro buzón. ¡Gracias por tomarte el tiempo"
        : "tu mensaje en nuestro buzón. ¡Muchas gracias";
  const close = item.kind === "QUEJA" ? ", ¿nos cuentas un poco más para resolverlo?" : "!";
  return `${hello}, te escribimos de ${siteName} por ${what}${close}`;
}

// Cuántos llevan cuánto sin atender (para el Resumen y la pantalla).
export function feedbackCounts(items: { status: string; kind: string }[]) {
  const counts = { NUEVO: 0, EN_PROCESO: 0, RESUELTO: 0, openComplaints: 0 };
  for (const i of items) {
    if (isFeedbackStatus(i.status)) counts[i.status] += 1;
    if (i.kind === "QUEJA" && i.status !== "RESUELTO") counts.openComplaints += 1;
  }
  return counts;
}
