import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getBusinessSettings } from "@/lib/settings";
import { getStoreProduct } from "@/lib/online-store";
import { orNotFound } from "@/lib/not-found";
import { PublicShell } from "@/components/publico/public-shell";
import { StoreNav } from "@/components/publico/store-nav";
import { StoreProductView } from "@/components/publico/store-product";

export async function generateMetadata({ params }: { params: Promise<{ productId: string }> }): Promise<Metadata> {
  const [{ publicSiteName }, product] = await Promise.all([
    getBusinessSettings(),
    getStoreProduct((await params).productId),
  ]);
  return { title: { absolute: product ? `${product.name} · ${publicSiteName}` : publicSiteName } };
}

export default async function TiendaProductoPage({ params }: { params: Promise<{ productId: string }> }) {
  const settings = await getBusinessSettings();
  if (!settings.onlineStoreEnabled) redirect("/registro");
  const product = await orNotFound(getStoreProduct((await params).productId));

  return (
    <PublicShell settings={settings} wide nav={<StoreNav signupEnabled={settings.webSignupEnabled} />}>
      <StoreProductView product={product} />
    </PublicShell>
  );
}
