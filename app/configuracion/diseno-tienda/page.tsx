import type { Metadata } from "next";
import { loadConfigurationPage } from "@/lib/config-page";
import { getStoreDesignState } from "@/lib/store-banners";
import { zonedDateKey } from "@/lib/time";
import { ConfigSectionPage } from "@/components/configuracion/config-section-page";
import { StoreDesign } from "@/components/configuracion/store-design";

export const metadata: Metadata = { title: "Configuración · Diseño de tienda" };

export default async function ConfiguracionDisenoTiendaPage() {
  const { actor } = await loadConfigurationPage();
  const state = await getStoreDesignState();
  return (
    <ConfigSectionPage
      employeeName={actor.name}
      title="Diseño de tienda"
      description="Banners de publicidad en la portada de la tienda en línea: se ven en carrusel, en el orden de la lista."
    >
      <StoreDesign state={state} today={zonedDateKey(new Date())} />
    </ConfigSectionPage>
  );
}
