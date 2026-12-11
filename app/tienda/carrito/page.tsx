import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getBusinessSettings } from "@/lib/settings";
import { PublicShell } from "@/components/publico/public-shell";
import { StoreNav } from "@/components/publico/store-nav";
import { StoreCheckout } from "@/components/publico/store-checkout";

export async function generateMetadata(): Promise<Metadata> {
  const { publicSiteName } = await getBusinessSettings();
  return { title: { absolute: `Carrito · ${publicSiteName}` } };
}

export default async function TiendaCarritoPage() {
  const settings = await getBusinessSettings();
  if (!settings.onlineStoreEnabled) redirect("/registro");

  return (
    <PublicShell settings={settings} wide nav={<StoreNav signupEnabled={settings.webSignupEnabled} />}>
      <StoreCheckout
        config={{
          pickupEnabled: settings.storePickupEnabled,
          deliveryEnabled: settings.storeDeliveryEnabled,
          deliveryFee: settings.storeDeliveryFee,
          freeDeliveryFrom: settings.storeFreeDeliveryFrom,
          deliveryArea: settings.storeDeliveryArea,
          storeAddress: settings.publicFullAddress ?? settings.address,
          storeHours: settings.publicHours,
        }}
      />
    </PublicShell>
  );
}
