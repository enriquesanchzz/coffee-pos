import type { Metadata } from "next";
import { loadConfigurationPage } from "@/lib/config-page";
import { ConfigSectionPage } from "@/components/configuracion/config-section-page";
import { OnlineStoreForm, PublicSiteForm } from "@/components/configuracion/public-site-form";
import { SizeGuideForm } from "@/components/configuracion/size-guide-form";

export const metadata: Metadata = { title: "Configuración · Sitio web" };

export default async function ConfiguracionSitioWebPage() {
  const { actor, settings } = await loadConfigurationPage();
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, "") || null;

  return (
    <ConfigSectionPage
      employeeName={actor.name}
      title="Sitio web"
      description="Registro en línea, tarjeta de lealtad y tienda que ven los clientes desde su celular."
    >
      <PublicSiteForm initial={settings} siteUrl={siteUrl} />
      <OnlineStoreForm initial={settings} siteUrl={siteUrl} />
      <SizeGuideForm initial={settings} />
    </ConfigSectionPage>
  );
}
