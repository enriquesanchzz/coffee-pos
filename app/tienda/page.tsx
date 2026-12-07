import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getBusinessSettings } from "@/lib/settings";
import { getStoreCatalog } from "@/lib/online-store";
import { PublicShell } from "@/components/publico/public-shell";
import { StoreNav } from "@/components/publico/store-nav";
import { StoreCatalog } from "@/components/publico/store-catalog";

export async function generateMetadata(): Promise<Metadata> {
  const { publicSiteName } = await getBusinessSettings();
  return {
    title: { absolute: `Tienda · ${publicSiteName}` },
    description: `Accesorios, juguetes y premios para tu mascota en ${publicSiteName}. Pide en línea y recoge o te lo llevamos.`,
  };
}

// Tienda en línea (Pet Shop). Cerrada → la portada es el registro.
export default async function TiendaPage() {
  const settings = await getBusinessSettings();
  if (!settings.onlineStoreEnabled) redirect("/registro");
  const products = await getStoreCatalog();
  const howText =
    settings.storePickupEnabled && settings.storeDeliveryEnabled
      ? "Pide en línea: recógelo en tienda o te lo llevamos. Pagas al recibirlo."
      : settings.storeDeliveryEnabled
        ? "Pide en línea y te lo llevamos. Pagas al recibirlo."
        : "Pide en línea y recógelo en tienda. Pagas al recogerlo.";

  return (
    <PublicShell settings={settings} wide nav={<StoreNav signupEnabled={settings.webSignupEnabled} />}>
      <div className="mb-5 text-center">
        <h1 className="text-2xl font-semibold">Para tu mascota</h1>
        <p className="mt-1 text-sm text-muted-foreground">{howText}</p>
      </div>
      {products.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">Pronto tendremos productos aquí.</p>
      ) : (
        <StoreCatalog products={products} />
      )}
    </PublicShell>
  );
}
