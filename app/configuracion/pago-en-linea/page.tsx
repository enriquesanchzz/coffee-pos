import type { Metadata } from "next";
import { loadConfigurationPage } from "@/lib/config-page";
import { ConfigSectionPage } from "@/components/configuracion/config-section-page";
import { ClipSettings, type ClipAdminState } from "@/components/configuracion/clip-settings";
import { clipKeysReadable, clipReturnOrigin, getClipConfig } from "@/lib/clip";

export const metadata: Metadata = { title: "Configuración · Pago en línea" };

export default async function ConfiguracionPagoEnLineaPage() {
  const { actor } = await loadConfigurationPage();
  const config = await getClipConfig();
  const keysSaved = clipKeysReadable(config);

  // Las claves son secretas: aquí solo se sabe si están guardadas.
  const state: ClipAdminState = {
    enabled: config.enabled,
    keysSaved,
    keysLost: !keysSaved && !!config.apiKey && !!config.secretKey,
    domainReady: clipReturnOrigin() !== null,
    lastError: config.lastError,
    lastErrorAt: config.lastErrorAt?.toISOString() ?? null,
  };

  return (
    <ConfigSectionPage
      employeeName={actor.name}
      title="Pago en línea"
      description="Cobra con tarjeta los pedidos de la tienda en línea, con tu cuenta de Clip."
    >
      <ClipSettings state={state} />
    </ConfigSectionPage>
  );
}
