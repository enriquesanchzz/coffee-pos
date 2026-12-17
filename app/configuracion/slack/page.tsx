import type { Metadata } from "next";
import { loadConfigurationPage } from "@/lib/config-page";
import { ConfigSectionPage } from "@/components/configuracion/config-section-page";
import { SlackSettings, type SlackAdminState } from "@/components/configuracion/slack-settings";
import { getSlackConfig, isSlackReady } from "@/lib/slack";

export const metadata: Metadata = { title: "Configuración · Slack" };

export default async function ConfiguracionSlackPage() {
  const { actor } = await loadConfigurationPage();
  const config = await getSlackConfig();

  // La URL del webhook es secreta: solo si está guardada y sus últimos 4.
  const state: SlackAdminState = {
    enabled: config.enabled,
    ready: isSlackReady(config),
    urlTail: config.webhookUrl ? config.webhookUrl.trim().slice(-4) : null,
    lastSentAt: config.lastSentAt?.toISOString() ?? null,
    lastError: config.lastError,
    lastErrorAt: config.lastErrorAt?.toISOString() ?? null,
  };

  return (
    <ConfigSectionPage
      employeeName={actor.name}
      title="Slack"
      description="Avisos internos en un canal de Slack: un mensaje por cada pedido nuevo de la tienda en línea."
    >
      <SlackSettings state={state} />
    </ConfigSectionPage>
  );
}
