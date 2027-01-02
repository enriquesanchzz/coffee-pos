import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getBusinessSettings } from "@/lib/settings";
import { getStoreCatalog, getStoreCategoryPhotos, getStoreCollections } from "@/lib/online-store";
import { contactWhatsApp, fulfillmentPhrase, storeFacts } from "@/lib/store-text";
import { isOnlinePaymentReady } from "@/lib/clip";
import { getLoyaltyInfo } from "@/lib/loyalty-info";
import { getWalletSummary } from "@/lib/loyalty-wallet";
import { prisma } from "@/lib/prisma";
import { absoluteUrl, publicSiteOrigin } from "@/lib/public-site";
import { categoryHref } from "@/lib/store-look";
import { breadcrumbJsonLd, categoryPageFor } from "@/lib/store-seo";
import { socialLinks } from "@/lib/social-links";
import { formatCurrency } from "@/lib/utils";
import { JsonLd } from "@/components/publico/json-ld";
import { StoreShell } from "@/components/publico/store-shell";
import { StoreCatalog } from "@/components/publico/store-catalog";
import { StoreHero } from "@/components/publico/store-hero";
import { loyaltyFacts, loyaltyStripData } from "@/components/publico/loyalty-strip";
import { getSignedInCustomer } from "@/lib/customer-account";
import { StoreComingSoon } from "@/components/publico/store-coming-soon";
import { getLiveStoreBanners } from "@/lib/store-banners";
import { StoreBanners } from "@/components/publico/store-banners";

function ogImages(url: string | null | undefined) {
  const abs = absoluteUrl(url);
  return abs ? [{ url: abs }] : undefined;
}

// La descripción (Google, WhatsApp) sale de las categorías que de verdad
// hay en la tienda, para no prometer lo que no se vende.
type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const [settings, products, params] = await Promise.all([getBusinessSettings(), getStoreCatalog(), searchParams]);
  const { publicSiteName } = settings;
  if (settings.storeComingSoon) {
    const title = `Muy pronto · ${publicSiteName}`;
    const description = `Estamos preparando la tienda en línea de ${publicSiteName}. Mientras, crea tu tarjeta de lealtad y junta puntos.`;
    return { title: { absolute: title }, description, openGraph: { type: "website", siteName: publicSiteName, title, description } };
  }
  // Cada categoría es una página propia para Google (lib/store-seo.ts).
  const page = categoryPageFor(products, params);
  if (page) {
    const title = `${page.name}${page.subcategory ? ` · ${page.category}` : ""} · ${publicSiteName}`;
    const description = `${page.name} en ${publicSiteName} desde ${formatCurrency(page.fromPrice)}. ${fulfillmentPhrase(settings)}`;
    const url = absoluteUrl(page.href);
    const image = products.find(
      (p) => p.imageUrl && p.category === page.category && (!page.subcategory || p.subcategory === page.subcategory)
    );
    return {
      title: { absolute: title },
      description,
      alternates: url ? { canonical: url } : undefined,
      openGraph: { type: "website", siteName: publicSiteName, title, description, url, images: ogImages(image?.imageUrl) },
    };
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

// Tienda en línea (Pet Shop). Antes de la fecha de apertura: la página de
// registro a la tarjeta, con la fecha (lib/store-launch.ts).
// Cerrada → la portada es el registro.
export default async function TiendaPage({ searchParams }: Props) {
  const settings = await getBusinessSettings();
  if (settings.storeComingSoon) {
    return (
      <StoreShell settings={settings} compact>
        <StoreComingSoon settings={settings} />
      </StoreShell>
    );
  }
  if (!settings.storeOpen) redirect("/registro");
  const origin = publicSiteOrigin();
  const [products, collections, me, banners, params, onlinePayment, loyaltyInfo, categoryPhotos] = await Promise.all([
    getStoreCatalog(),
    getStoreCollections(settings.storeGiftMaxPrice),
    getSignedInCustomer(),
    getLiveStoreBanners(),
    searchParams,
    isOnlinePaymentReady(),
    getLoyaltyInfo(settings),
    getStoreCategoryPhotos(),
  ]);
  const wallet = me ? await getWalletSummary(prisma, me.id) : null;

  const page = categoryPageFor(products, params);
  const social = socialLinks(settings).map((s) => s.href);
  // La portada dice quién es el negocio; una categoría, dónde está.
  const jsonLd = page
    ? breadcrumbJsonLd(origin, [
        { label: "Tienda", href: "/tienda" },
        { label: page.category, href: categoryHref(page.category) },
        ...(page.subcategory ? [{ label: page.subcategory, href: page.href }] : []),
      ])
    : origin
      ? {
          "@context": "https://schema.org",
          "@type": "OnlineStore",
          name: settings.publicSiteName,
          url: `${origin}/tienda`,
          logo: absoluteUrl(settings.publicLogoUrl),
          email: settings.publicEmail ?? undefined,
          sameAs: social.length > 0 ? social : undefined,
        }
      : null;

  return (
    <StoreShell settings={settings} mainClassName="max-w-none px-0">
      <JsonLd data={jsonLd} />
      {products.length === 0 ? (
        <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-4 px-4 pt-4 md:px-6">
          <StoreHero />
          <StoreBanners banners={banners.banners} seconds={banners.seconds} />
          <p className="py-10 text-center text-lg">Pronto tendremos productos aquí.</p>
        </div>
      ) : (
        <StoreCatalog
          products={products}
          collections={collections}
          loyalty={loyaltyStripData(settings, me !== null)}
          loyaltyFacts={loyaltyFacts(loyaltyInfo, me !== null)}
          banners={banners.banners}
          bannerSeconds={banners.seconds}
          facts={storeFacts(settings, onlinePayment)}
          categoryPhotos={categoryPhotos}
          points={wallet ? wallet.units.reduce((sum, u) => sum + u.points, 0) : null}
          whatsapp={contactWhatsApp(settings)?.digits ?? null}
        />
      )}
    </StoreShell>
  );
}
