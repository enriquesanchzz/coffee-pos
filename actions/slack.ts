"use server";

import { revalidatePath } from "next/cache";
import { safeAction } from "@/lib/safe-action";
import { auditSettings } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { requirePasswordSession, SessionExpiredError } from "@/lib/session";
import { requirePermission } from "@/lib/permissions";
import { getSlackConfig, postToSlack, siteNameForSlack } from "@/lib/slack";
import { buildTestSlackMessage, isSlackWebhookUrl } from "@/lib/slack-message";

const slackSnapshot = () =>
  prisma.slackConfig.findUnique({ where: { branchId: DEFAULT_BRANCH_ID } }) as Promise<Record<string, unknown> | null>;

// Configuración → Slack (solo con sesión de Administración). Ver lib/slack.ts.

async function requireConfigActor() {
  const actor = await requirePasswordSession();
  if (!actor) {
    throw new SessionExpiredError("Necesitas iniciar sesión de Administración para hacer esto.", "/administracion/login?error=sesion");
  }
  await requirePermission(actor.id, DEFAULT_BRANCH_ID, "CONFIGURACION_SISTEMA_GESTIONAR");
  return actor;
}

const BAD_URL = "Esa no es una URL de Incoming Webhook de Slack: empieza con https://hooks.slack.com/services/.";

export type SaveSlackInput = {
  enabled: boolean;
  // Vacío = conservar la guardada (nunca se manda de vuelta al navegador).
  webhookUrl: string;
};

export const saveSlackSettings = safeAction(auditSettings("Slack", async function saveSlackSettings(input: SaveSlackInput) {
  await requireConfigActor();
  const current = await getSlackConfig();
  const typed = input.webhookUrl.trim();
  if (typed && !isSlackWebhookUrl(typed)) throw new Error(BAD_URL);
  const webhookUrl = typed || current.webhookUrl;
  if (input.enabled && !webhookUrl) throw new Error("Para activar los avisos, pega la URL del webhook de Slack.");

  await prisma.slackConfig.update({
    where: { branchId: DEFAULT_BRANCH_ID },
    data: {
      enabled: input.enabled,
      webhookUrl,
      // Con una URL nueva, el error anterior ya no aplica.
      ...(typed && typed !== current.webhookUrl ? { lastError: null, lastErrorAt: null } : {}),
    },
  });
  revalidatePath("/configuracion/slack");
}, slackSnapshot));

// Borra la URL (p. ej. si se filtró) y apaga los avisos.
export const clearSlackWebhook = safeAction(auditSettings("Slack", async function clearSlackWebhook() {
  await requireConfigActor();
  await getSlackConfig();
  await prisma.slackConfig.update({
    where: { branchId: DEFAULT_BRANCH_ID },
    data: { enabled: false, webhookUrl: null, lastError: null, lastErrorAt: null },
  });
  revalidatePath("/configuracion/slack");
}, slackSnapshot));

// Manda un mensaje de prueba con la URL guardada (aunque los avisos estén apagados).
export const sendSlackTest = safeAction(async function sendSlackTest(): Promise<{ ok: boolean; error: string | null }> {
  await requireConfigActor();
  const config = await getSlackConfig();
  if (!config.webhookUrl) throw new Error("Primero pega la URL del webhook y guarda.");
  const result = await postToSlack(config.webhookUrl, buildTestSlackMessage(await siteNameForSlack()));
  revalidatePath("/configuracion/slack");
  return { ok: result.ok, error: result.ok ? null : result.error };
});
