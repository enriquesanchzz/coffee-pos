import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { applyWebhookPayload, getWhatsAppConfig, verifyWebhookSignature } from "@/lib/whatsapp";

// Webhook de la Cloud API de WhatsApp (Meta). Entra por la puerta pública
// (server.js y el túnel lo permiten solo a esta ruta).
// - GET: Meta lo llama una vez al suscribirlo; se responde el "challenge" si
//   el token coincide con el de Configuración → WhatsApp.
// - POST: avisos de entregado / leído / falló, firmados con el App Secret
//   (X-Hub-Signature-256); sin firma válida se ignora.
export const dynamic = "force-dynamic";
const MAX_BODY_BYTES = 256_000;

function sameToken(given: string | null, expected: string | null | undefined) {
  if (!given || !expected?.trim()) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const config = await getWhatsAppConfig();
  // Token vacío en Configuración = nadie puede suscribir (antes un token
  // vacío coincidía con un hub.verify_token vacío).
  if (params.get("hub.mode") === "subscribe" && sameToken(params.get("hub.verify_token"), config.verifyToken)) {
    return new NextResponse(params.get("hub.challenge") ?? "", { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  return new NextResponse("No autorizado", { status: 403 });
}

export async function POST(request: Request) {
  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return new NextResponse("Demasiado grande", { status: 413 });
  const config = await getWhatsAppConfig();
  if (!config.appSecret || !verifyWebhookSignature(raw, request.headers.get("x-hub-signature-256"), config.appSecret)) {
    return new NextResponse("Firma inválida", { status: 401 });
  }
  try {
    await applyWebhookPayload(JSON.parse(raw));
  } catch (err) {
    console.error("[whatsapp] webhook", err);
  }
  // Siempre 200 con firma válida: si no, Meta reintenta el mismo aviso.
  return NextResponse.json({ ok: true });
}
