import "server-only";
import { randomUUID } from "node:crypto";
import { Prisma, type ClipConfig } from "@prisma/client";
import { prisma } from "./prisma";
import { DEFAULT_BRANCH_ID } from "./constants";
import { openSecret } from "./secret-box";
import { publicSiteOrigin } from "./public-site";
import { isClipCheckoutUrl, type ClipCheckout } from "./online-payments-shared";

// API de Clip: Checkout Redireccionado (el cliente paga en la página de Clip,
// aquí nunca llegan los datos de su tarjeta) y Reembolsos. Documentación:
// https://developer.clip.mx. Clip no tiene modo de prueba para este checkout.

const TIMEOUT_MS = 12_000;

// Las pruebas e2e cambian la API por un simulador local.
const mockBase = () => process.env.CLIP_API_BASE?.trim().replace(/\/+$/, "") || null;
const apiBase = () => mockBase() ?? "https://api.payclip.com";

// Dominio al que Clip regresa al cliente. Sin él no hay pago en línea.
export function clipReturnOrigin(): string | null {
  const origin = publicSiteOrigin();
  if (origin?.startsWith("https://")) return origin;
  return mockBase() ? `http://127.0.0.1:${process.env.PUBLIC_PORT}` : null;
}

export async function getClipConfig(): Promise<ClipConfig> {
  const existing = await prisma.clipConfig.findUnique({ where: { branchId: DEFAULT_BRANCH_ID } });
  if (existing) return existing;
  try {
    return await prisma.clipConfig.create({ data: { branchId: DEFAULT_BRANCH_ID } });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return prisma.clipConfig.findUniqueOrThrow({ where: { branchId: DEFAULT_BRANCH_ID } });
    }
    throw err;
  }
}

function authHeader(config: ClipConfig | null): string | null {
  const apiKey = openSecret(config?.apiKey);
  const secretKey = openSecret(config?.secretKey);
  return apiKey && secretKey ? `Basic ${Buffer.from(`${apiKey}:${secretKey}`).toString("base64")}` : null;
}

export function clipKeysReadable(config: ClipConfig): boolean {
  return authHeader(config) !== null;
}

// ¿La tienda ofrece pagar en línea?
export async function isOnlinePaymentReady(): Promise<boolean> {
  const config = await prisma.clipConfig.findUnique({ where: { branchId: DEFAULT_BRANCH_ID } });
  return !!config?.enabled && authHeader(config) !== null && clipReturnOrigin() !== null;
}

// status null: sin respuesta (no se sabe si Clip lo hizo).
export class ClipError extends Error {
  constructor(
    message: string,
    readonly status: number | null
  ) {
    super(message);
  }
}

async function noteError(error: string | null) {
  await prisma.clipConfig
    .updateMany({
      where: { branchId: DEFAULT_BRANCH_ID, ...(error ? {} : { lastError: { not: null } }) },
      data: { lastError: error, lastErrorAt: error ? new Date() : null },
    })
    .catch(() => {});
}

async function call(method: "GET" | "POST", path: string, body?: object, headers: Record<string, string> = {}) {
  const auth = authHeader(await getClipConfig());
  if (!auth) throw new ClipError("Faltan las claves de Clip (Configuración → Pago en línea).", 401);
  let res: Response;
  let text: string;
  try {
    res = await fetch(`${apiBase()}${path}`, {
      method,
      headers: { Authorization: auth, Accept: "application/json", "Content-Type": "application/json", ...headers },
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    text = await res.text();
  } catch {
    const message = "Clip no respondió. Revisa el internet del servidor.";
    await noteError(message);
    throw new ClipError(message, null);
  }
  let data: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) data = parsed;
  } catch {
    // Sin JSON: se usa solo el código.
  }
  if (!res.ok) {
    const detail = str(data.status_message) ?? str(data.message) ?? str(data.error_message);
    const message =
      res.status === 401 || res.status === 403
        ? "Clip rechazó las claves. Revísalas en Configuración → Pago en línea."
        : `Clip respondió ${res.status}${detail ? `: ${detail.slice(0, 160)}` : ""}.`;
    if (res.status !== 404) await noteError(message);
    throw new ClipError(message, res.status);
  }
  await noteError(null);
  return data;
}

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

export async function createCheckout(input: {
  amount: number;
  description: string;
  reference: string;
  returnUrl: string;
  webhookUrl: string;
  expiresAt: Date;
}): Promise<{ id: string; url: string }> {
  const data = await call("POST", "/v2/checkout", {
    amount: input.amount,
    currency: "MXN",
    purchase_description: input.description,
    redirection_url: { success: input.returnUrl, error: input.returnUrl, default: input.returnUrl },
    override_settings: { locale: "es-MX", tip_enabled: false },
    // Solo el folio: los datos del cliente se quedan aquí.
    metadata: { external_reference: input.reference },
    // Sin efectivo (OXXO): tarda en confirmarse y no se puede reembolsar.
    custom_payment_options: { payment_method_types: ["debit", "credit"] },
    expires_at: input.expiresAt.toISOString().replace(/\.\d{3}Z$/, "Z"),
    webhook_url: input.webhookUrl,
  });
  const id = str(data.payment_request_id);
  const url = str(data.payment_request_url);
  if (!id || !url || (!isClipCheckoutUrl(url) && !(mockBase() && url.startsWith(mockBase()!)))) {
    throw new ClipError("Clip no mandó el link de pago.", null);
  }
  return { id, url };
}

export async function getCheckout(id: string): Promise<ClipCheckout> {
  const data = await call("GET", `/v2/checkout/${encodeURIComponent(id)}`);
  const metadata = (data.metadata ?? {}) as Record<string, unknown>;
  return {
    status: str(data.status) ?? "",
    amount: Number(data.amount),
    currency: str(data.currency) ?? "",
    receiptNo: str(data.receipt_no),
    reference: str(metadata.external_reference),
  };
}

export type ClipRefund = { id: string | null; status: string };

export async function requestRefund(input: { receiptNo: string; amount: number; reason: string }): Promise<ClipRefund> {
  const data = await call(
    "POST",
    "/refunds",
    { reference: { type: "receipt", id: input.receiptNo }, amount: input.amount, reason: input.reason },
    { "idempotency-key": randomUUID() }
  );
  return { id: str(data.id), status: (str(data.status) ?? "").toLowerCase() };
}

export async function getRefund(id: string): Promise<ClipRefund> {
  const data = await call("GET", `/refunds/${encodeURIComponent(id)}`);
  return { id: str(data.id), status: (str(data.status) ?? "").toLowerCase() };
}

// "Probar conexión": consulta un link que no existe. Con las claves bien,
// Clip contesta que no lo encuentra; no se crea ni se cobra nada.
export async function testClipConnection(): Promise<{ ok: boolean; error: string | null }> {
  try {
    await getCheckout(randomUUID());
    return { ok: true, error: null };
  } catch (err) {
    if (!(err instanceof ClipError)) throw err;
    if (err.status === 404 || err.status === 400) {
      await noteError(null);
      return { ok: true, error: null };
    }
    return { ok: false, error: err.message };
  }
}
