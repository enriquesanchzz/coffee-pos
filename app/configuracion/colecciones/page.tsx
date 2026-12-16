import type { Metadata } from "next";
import { loadConfigurationPage } from "@/lib/config-page";
import { getCollectionProductOptions, getCollectionsAdmin } from "@/lib/collections";
import { zonedDateKey } from "@/lib/time";
import { ConfigSectionPage } from "@/components/configuracion/config-section-page";
import { CollectionsManager } from "@/components/configuracion/collections-manager";

export const metadata: Metadata = { title: "Configuración · Colecciones" };

export default async function ConfiguracionColeccionesPage() {
  const { actor } = await loadConfigurationPage();
  const [collections, products] = await Promise.all([getCollectionsAdmin(), getCollectionProductOptions()]);
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, "") || null;

  return (
    <ConfigSectionPage
      employeeName={actor.name}
      title="Colecciones"
      description="Grupos de productos de la tienda en línea (ej. Navidad), de cualquier categoría y con fechas opcionales."
    >
      <CollectionsManager collections={collections} products={products} today={zonedDateKey(new Date())} siteUrl={siteUrl} />
    </ConfigSectionPage>
  );
}
