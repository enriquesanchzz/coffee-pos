import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getBusinessSettings } from "@/lib/settings";
import { getStoreCatalog, getStoreCollections } from "@/lib/online-store";
import { fulfillmentPhrase } from "@/lib/store-text";
import { absoluteUrl, publicSiteOrigin } from "@/lib/public-site";
import { StoreShell } from "@/components/publico/store-shell";
import { StoreCatalog } from "@/components/publico/store-catalog";
import { StoreHero } from "@/components/publico/store-hero";
import { loyaltyStripData } from "@/components/publico/loyalty-strip";
import { getSignedInCustomer } from "@/lib/customer-account";
import { getLoyaltyInfo } from "@/lib/loyalty-info";
import { StoreComingSoon } from "@/components/publico/store-coming-soon";
import { getLiveStoreBanners } from "@/lib/store-banners";
import { StoreBanners } from "@/components/publico/store-banners";

function ogImages(url: string | null | undefined) {
  const abs = absoluteUrl(url);
  return abs ? [{ url: abs }] : undefined;
}

// La descripción (Google, WhatsApp) sale de las categorías que de verdad
// hay en la tienda, para no prometer lo que no se vende.
export async function generateMetadata(): Promise<Metadata> {
  const [settings, products] = await Promise.all([getBusinessSettings(), getStoreCatalog()]);
  const { publicSiteName } = settings;
  if (settings.storeComingSoon) {
    const title = `Muy pronto · ${publicSiteName}`;
    const description = `Estamos preparando la tienda en línea de ${publicSiteName}. Mientras, crea tu tarjeta de lealtad y junta puntos.`;
    return { title: { absolute: title }, description, openGraph: { type: "website", siteName: publicSiteName, title, description } };
  }
  const categories = [...new Set(products.map((p) => p.category.trim()))].filter(Boolean);
  const what =
    categories.length === 0
      ? "Productos"
      : categories.length === 1
        ? categories[0]
        : `${categories.slice(0, -1).join(", ")} y ${categories.at(-1)!.toLowerCase()}`;
  const title = `Tienda · ${publicSiteName}`;
  const description = `${what} en ${publicSiteName}. ${fulfillmentPhrase(settings)}`;
  const origin = publicSiteOrigin();
  return {
    title: { absolute: title },
    description,
    alternates: origin ? { canonical: `${origin}/tienda` } : undefined,
    openGraph: {
      type: "website",
      siteName: publicSiteName,
      title,
      description,
      url: origin ? `${origin}/tienda` : undefined,
      images: ogImages(products.find((p) => p.imageUrl)?.imageUrl),
    },
  };
}

// Tienda en línea (Pet Shop). Antes de la fecha de apertura: "En
// construcción" con cuenta regresiva y registro (lib/store-launch.ts).
// Cerrada → la portada es el registro.
export default async function TiendaPage() {
  const settings = await getBusinessSettings();
  if (settings.storeComingSoon) {
    return (
      <StoreShell settings={settings}>
        <StoreComingSoon settings={settings} info={await getLoyaltyInfo(settings)} />
      </StoreShell>
    );
  }
  if (!settings.storeOpen) redirect("/registro");
  const [products, collections, me, banners] = await Promise.all([
    getStoreCatalog(),
    getStoreCollections(settings.storeGiftMaxPrice),
    getSignedInCustomer(),
    getLiveStoreBanners(),
  ]);

  return (
    <StoreShell settings={settings}>
      {products.length === 0 ? (
        <>
          {banners.banners.length > 0 ? (
            <>
              <h1 className="sr-only">Tienda en línea · Todo para consentir a tu peludo</h1>
              <StoreBanners banners={banners.banners} seconds={banners.seconds} />
            </>
          ) : (
            <StoreHero />
          )}
          <p className="py-10 text-center text-sm text-pdp-text-2">Pronto tendremos productos aquí.</p>
        </>
      ) : (
        <StoreCatalog
          products={products}
          collections={collections}
          loyalty={loyaltyStripData(settings, me !== null)}
          banners={banners.banners}
          bannerSeconds={banners.seconds}
        />
      )}
    </StoreShell>
  );
}
