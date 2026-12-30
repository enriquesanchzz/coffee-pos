"use server";

import { revalidatePath } from "next/cache";
import { safeAction } from "@/lib/safe-action";
import { auditSettings } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { requirePasswordSession, SessionExpiredError } from "@/lib/session";
import { requirePermission } from "@/lib/permissions";
import { sealSecret } from "@/lib/secret-box";
import { clipKeysReadable, clipReturnOrigin, getClipConfig, testClipConnection } from "@/lib/clip";

const clipSnapshot = () =>
  prisma.clipConfig.findUnique({ where: { branchId: DEFAULT_BRANCH_ID } }) as Promise<Record<string, unknown> | null>;

// Configuración → Pago en línea (solo con sesión de Administración). Ver lib/clip.ts.

async function requireConfigActor() {
  const actor = await requirePasswordSession();
  if (!actor) {
    throw new SessionExpiredError("Necesitas iniciar sesión de Administración para hacer esto.", "/administracion/login?error=sesion");
  }
  await requirePermission(actor.id, DEFAULT_BRANCH_ID, "CONFIGURACION_SISTEMA_GESTIONAR");
  return actor;
}

export type SaveClipInput = {
  enabled: boolean;
  // Vacías = conservar las guardadas (nunca se mandan de vuelta al navegador).
  apiKey: string;
  secretKey: string;
};

function cleanKey(value: string, label: string) {
  const key = value.trim();
  if (key && !/^[\x21-\x7e]{8,200}$/.test(key)) throw new Error(`${label}: cópiala completa y sin espacios desde el panel de Clip.`);
  return key;
}

export const saveClipSettings = safeAction(auditSettings("Pago en línea", async function saveClipSettings(input: SaveClipInput) {
  await requireConfigActor();
  const current = await getClipConfig();
  const apiKey = cleanKey(input.apiKey, "Clave API");
  const secretKey = cleanKey(input.secretKey, "Clave secreta");
  if (apiKey.startsWith("test_")) throw new Error("Esa clave API es de prueba (test_). Usa la de producción.");
  const next = {
    ...current,
    apiKey: apiKey ? sealSecret(apiKey) : current.apiKey,
    secretKey: secretKey ? sealSecret(secretKey) : current.secretKey,
  };
  if (input.enabled) {
    if (!clipKeysReadable(next)) throw new Error("Para activar el pago en línea, escribe la clave API y la clave secreta de Clip.");
    if (!clipReturnOrigin()) throw new Error("Falta el dominio público con https en el servidor (NEXT_PUBLIC_SITE_URL).");
  }
  await prisma.clipConfig.update({
    where: { branchId: DEFAULT_BRANCH_ID },
    data: {
      enabled: input.enabled,
      apiKey: next.apiKey,
      secretKey: next.secretKey,
      ...(apiKey || secretKey ? { lastError: null, lastErrorAt: null } : {}),
    },
  });
  revalidatePath("/configuracion/pago-en-linea");
}, clipSnapshot));

// Borra las claves (p. ej. si se filtraron) y apaga el pago en línea.
export const clearClipKeys = safeAction(auditSettings("Pago en línea", async function clearClipKeys() {
  await requireConfigActor();
  await getClipConfig();
  const pending = await prisma.onlinePayment.count({
    where: { OR: [{ order: { status: "POR_PAGAR" } }, { order: { status: "CANCELADO" }, status: { in: ["PAGADO", "REEMBOLSANDO"] } }] },
  });
  if (pending > 0) {
    throw new Error("Hay pagos o reembolsos pendientes (Pedidos en línea → Pagos en línea). Apágalo y borra las claves cuando terminen.");
  }
  await prisma.clipConfig.update({
    where: { branchId: DEFAULT_BRANCH_ID },
    data: { enabled: false, apiKey: null, secretKey: null, lastError: null, lastErrorAt: null },
  });
  revalidatePath("/configuracion/pago-en-linea");
}, clipSnapshot));

export const testClip = safeAction(async function testClip(): Promise<{ ok: boolean; error: string | null }> {
  await requireConfigActor();
  if (!clipKeysReadable(await getClipConfig())) throw new Error("Primero escribe las claves y guarda.");
  const result = await testClipConnection();
  revalidatePath("/configuracion/pago-en-linea");
  return result;
});
