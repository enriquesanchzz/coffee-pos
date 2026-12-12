import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getBusinessSettings } from "@/lib/settings";
import { getStoreCatalog } from "@/lib/online-store";
import { absoluteUrl, publicSiteOrigin } from "@/lib/public-site";
import { StoreShell } from "@/components/publico/store-shell";
import { StoreCatalog } from "@/components/publico/store-catalog";

function ogImages(url: string | null | undefined) {
  const abs = absoluteUrl(url);
  return abs ? [{ url: abs }] : undefined;
}

// La descripción (Google, WhatsApp) sale de las categorías que de verdad
// hay en la tienda, para no prometer lo que no se vende.
export async function generateMetadata(): Promise<Metadata> {
  const [settings, products] = await Promise.all([getBusinessSettings(), getStoreCatalog()]);
  const { publicSiteName } = settings;
  const categories = [...new Set(products.map((p) => p.category.trim()))].filter(Boolean);
  const what =
    categories.length === 0
      ? "Productos"
      : categories.length === 1
        ? categories[0]
        : `${categories.slice(0, -1).join(", ")} y ${categories.at(-1)!.toLowerCase()}`;
  const title = `Tienda · ${publicSiteName}`;
  const description = `${what} en ${publicSiteName}. Pide en línea y recoge en tienda o te lo llevamos.`;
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
    <StoreShell settings={settings}>
      <div className="mb-5 mt-2">
        <h1 className="text-[30px] font-semibold leading-tight tracking-[-0.5px]">Tienda en línea</h1>
        <p className="mt-1 text-sm text-pdp-text-2">{howText}</p>
      </div>
      {products.length === 0 ? (
        <p className="py-10 text-center text-sm text-pdp-text-2">Pronto tendremos productos aquí.</p>
      ) : (
        <StoreCatalog products={products} />
      )}
    </StoreShell>
  );
}
