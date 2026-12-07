import type { Metadata } from "next";
import { loadConfigurationPage } from "@/lib/config-page";
import { ConfigSectionPage } from "@/components/configuracion/config-section-page";
import { PublicSiteForm } from "@/components/configuracion/public-site-form";

export const metadata: Metadata = { title: "Configuración · Sitio web" };

export default async function ConfiguracionSitioWebPage() {
  const { actor, settings } = await loadConfigurationPage();
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, "") || null;

  return (
    <ConfigSectionPage
      employeeName={actor.name}
      title="Sitio web"
      description="Registro en línea y tarjeta de lealtad que ven los clientes desde su celular."
    >
      <PublicSiteForm initial={settings} siteUrl={siteUrl} />
    </ConfigSectionPage>
  );
}
