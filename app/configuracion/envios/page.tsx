import type { Metadata } from "next";
import { loadConfigurationPage } from "@/lib/config-page";
import { ConfigSectionPage } from "@/components/configuracion/config-section-page";
import { DeliverySettings } from "@/components/configuracion/delivery-settings";
import { getDeliveryAdminState } from "@/lib/delivery-zones";

export const metadata: Metadata = { title: "Configuración · Envíos" };

export default async function ConfiguracionEnviosPage() {
  const { actor } = await loadConfigurationPage();
  const state = await getDeliveryAdminState();

  return (
    <ConfigSectionPage
      employeeName={actor.name}
      title="Envíos"
      description="Envío a domicilio por zonas: cuánto cuesta cada una, qué colonias cubre y cuáles están activas."
    >
      <DeliverySettings state={state} />
    </ConfigSectionPage>
  );
}
