import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getBusinessSettings } from "@/lib/settings";
import { StoreShell } from "@/components/publico/store-shell";
import { StoreCheckout } from "@/components/publico/store-checkout";
import { getSignedInCustomer } from "@/lib/customer-account";

export async function generateMetadata(): Promise<Metadata> {
  const { publicSiteName } = await getBusinessSettings();
  return { title: { absolute: `Carrito · ${publicSiteName}` } };
}

export default async function TiendaCarritoPage() {
  const settings = await getBusinessSettings();
  if (!settings.onlineStoreEnabled) redirect("/registro");
  const me = await getSignedInCustomer();

  return (
    <StoreShell settings={settings}>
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
        customer={me ? { name: me.name, phone: me.phone } : null}
      />
    </StoreShell>
  );
}
