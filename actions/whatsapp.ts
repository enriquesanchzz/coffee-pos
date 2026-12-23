"use server";

import { revalidatePath } from "next/cache";
import { safeAction } from "@/lib/safe-action";
import { auditSettings } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { getSessionEmployeeId, requirePasswordSession, SessionExpiredError } from "@/lib/session";
import { requirePermission } from "@/lib/permissions";
import { normalizePhoneMx } from "@/lib/validation";
import { deliverWhatsApp, getWhatsAppConfig, queueWhatsApp } from "@/lib/whatsapp";
import { runDailyWhatsApp, sendLoyaltyCardWhatsApp, type DailyResult } from "@/lib/whatsapp-notify";
import type { WhatsAppMessageStatus } from "@prisma/client";


const whatsAppSnapshot = () =>
  prisma.whatsAppConfig.findUnique({ where: { branchId: DEFAULT_BRANCH_ID } }) as Promise<Record<string, unknown> | null>;

// Configuración → WhatsApp (solo con sesión de Administración) y el envío
// de la tarjeta desde caja. Ver lib/whatsapp.ts.

async function requireConfigActor() {
  const actor = await requirePasswordSession();
  if (!actor) {
    throw new SessionExpiredError("Necesitas iniciar sesión de Administración para hacer esto.", "/administracion/login?error=sesion");
  }
  await requirePermission(actor.id, DEFAULT_BRANCH_ID, "CONFIGURACION_SISTEMA_GESTIONAR");
  return actor;
}

function revalidateWhatsApp() {
  revalidatePath("/configuracion/whatsapp");
  // Los ajustes (número de contacto, avisos automáticos) van en el layout.
  revalidatePath("/", "layout");
}

const ID_PATTERN = /^\d{5,25}$/;

export type SaveWhatsAppInput = {
  whatsappPhone: string;
  enabled: boolean;
  phoneNumberId: string;
  businessAccountId: string;
  // Vacío = conservar el guardado (nunca se manda de vuelta al navegador).
  accessToken: string;
  appSecret: string;
  sendOrders: boolean;
  sendWelcome: boolean;
  sendReminders: boolean;
  sendBirthdays: boolean;
  sendStockAlerts?: boolean;
  sendAbandonedCarts?: boolean;
  sendSurveys?: boolean;
  dailyHour: number;
};

export const saveWhatsAppSettings = safeAction(auditSettings("WhatsApp", async function saveWhatsAppSettings(input: SaveWhatsAppInput) {
  await requireConfigActor();
  const current = await getWhatsAppConfig();

  const rawPhone = input.whatsappPhone.trim();
  const whatsappPhone = rawPhone ? normalizePhoneMx(rawPhone) : null;
  if (rawPhone && !whatsappPhone) throw new Error("El número de WhatsApp de la tienda debe tener 10 dígitos.");

  const phoneNumberId = input.phoneNumberId.trim();
  const businessAccountId = input.businessAccountId.trim();
  if (phoneNumberId && !ID_PATTERN.test(phoneNumberId)) throw new Error("El Phone Number ID son solo números (de Meta, no el teléfono).");
  if (businessAccountId && !ID_PATTERN.test(businessAccountId)) throw new Error("El WhatsApp Business Account ID son solo números.");
  const accessToken = input.accessToken.trim() || current.accessToken;
  const appSecret = input.appSecret.trim() || current.appSecret;
  if (input.accessToken.trim() && (input.accessToken.trim().length < 50 || /\s/.test(input.accessToken.trim()))) {
    throw new Error("Ese token no parece completo: cópialo otra vez desde Meta.");
  }
  if (input.appSecret.trim() && !/^[0-9a-f]{32}$/i.test(input.appSecret.trim())) {
    throw new Error("La clave secreta de la app son 32 letras y números (Meta → Configuración de la app → Básica).");
  }
  if (input.enabled && (!phoneNumberId || !accessToken)) {
    throw new Error("Para conectar, captura el Phone Number ID y el token de acceso.");
  }
  if (!Number.isInteger(input.dailyHour) || input.dailyHour < 7 || input.dailyHour > 19) {
    throw new Error("La hora de envío debe estar entre las 7 y las 19 h.");
  }

  await prisma.$transaction([
    prisma.branch.update({ where: { id: DEFAULT_BRANCH_ID }, data: { whatsappPhone } }),
    prisma.whatsAppConfig.update({
      where: { branchId: DEFAULT_BRANCH_ID },
      data: {
        enabled: input.enabled,
        phoneNumberId: phoneNumberId || null,
        businessAccountId: businessAccountId || null,
        accessToken,
        appSecret,
        sendOrders: input.sendOrders,
        sendWelcome: input.sendWelcome,
        sendReminders: input.sendReminders,
        sendBirthdays: input.sendBirthdays,
        ...(typeof input.sendStockAlerts === "boolean" ? { sendStockAlerts: input.sendStockAlerts } : {}),
        ...(typeof input.sendAbandonedCarts === "boolean" ? { sendAbandonedCarts: input.sendAbandonedCarts } : {}),
        ...(typeof input.sendSurveys === "boolean" ? { sendSurveys: input.sendSurveys } : {}),
        dailyHour: input.dailyHour,
      },
    }),
  ]);
  revalidateWhatsApp();
}, whatsAppSnapshot));

// Borra el token y la clave (p. ej. si se filtraron) y desconecta.
export const clearWhatsAppCredentials = safeAction(auditSettings("WhatsApp", async function clearWhatsAppCredentials() {
  await requireConfigActor();
  await getWhatsAppConfig();
  await prisma.whatsAppConfig.update({
    where: { branchId: DEFAULT_BRANCH_ID },
    data: { enabled: false, accessToken: null, appSecret: null },
  });
  revalidateWhatsApp();
}, whatsAppSnapshot));

export type WhatsAppSendResult = { status: WhatsAppMessageStatus; error: string | null };

export const sendWhatsAppTest = safeAction(async function sendWhatsAppTest(input: { phone: string }): Promise<WhatsAppSendResult> {
  await requireConfigActor();
  const phone = normalizePhoneMx(input.phone);
  if (!phone) throw new Error("Escribe un celular de 10 dígitos.");
  const sent = await queueWhatsApp({ kind: "PRUEBA", dedupeKey: `prueba:${Date.now()}`, phone, params: [] });
  if (!sent) throw new Error("Primero conecta WhatsApp: activa la conexión, captura los datos de Meta y guarda.");
  revalidatePath("/configuracion/whatsapp");
  return { status: sent.status, error: sent.error };
});

export const runWhatsAppDailyNow = safeAction(async function runWhatsAppDailyNow(): Promise<DailyResult> {
  await requireConfigActor();
  const result = await runDailyWhatsApp({ force: true });
  revalidatePath("/configuracion/whatsapp");
  revalidatePath("/clientes/recordatorios");
  revalidatePath("/clientes/cumpleanos");
  return result;
});

export const retryWhatsAppMessage = safeAction(async function retryWhatsAppMessage(input: { messageId: string }): Promise<WhatsAppSendResult> {
  await requireConfigActor();
  const { count } = await prisma.whatsAppMessage.updateMany({
    where: { id: input.messageId, status: "FALLIDO" },
    data: { status: "PENDIENTE", attempts: 0, nextAttemptAt: null, error: null },
  });
  if (count === 0) throw new Error("Ese mensaje ya no está como fallido.");
  const result = await deliverWhatsApp(input.messageId);
  revalidatePath("/configuracion/whatsapp");
  return { status: result.status, error: result.error };
});

// Desde caja o Clientes: manda (otra vez) la tarjeta de lealtad.
export const sendCustomerCardWhatsApp = safeAction(async function sendCustomerCardWhatsApp(input: {
  customerId: string;
}): Promise<WhatsAppSendResult> {
  const employeeId = await getSessionEmployeeId();
  if (!employeeId) throw new SessionExpiredError("Tu sesión expiró. Vuelve a ingresar tu PIN.");
  await requirePermission(employeeId, DEFAULT_BRANCH_ID, "VENTA_REALIZAR");
  const sent = await sendLoyaltyCardWhatsApp(input.customerId, { welcome: false });
  if (!sent) throw new Error("No se pudo mandar solo: revisa el teléfono del cliente o usa el botón de WhatsApp.");
  return { status: sent.status, error: sent.error };
});
