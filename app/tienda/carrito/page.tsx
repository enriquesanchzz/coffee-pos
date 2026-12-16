import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getBusinessSettings } from "@/lib/settings";
import { StoreShell } from "@/components/publico/store-shell";
import { StoreCheckout } from "@/components/publico/store-checkout";
import { openingHours, publicAddress } from "@/lib/store-text";
import { getSignedInCustomer } from "@/lib/customer-account";
import { loyaltyStripData } from "@/components/publico/loyalty-strip";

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
          storeAddress: publicAddress(settings),
          storeHours: openingHours(settings),
          paymentMethods: settings.storePaymentMethods,
        }}
        customer={me ? { name: me.name, phone: me.phone } : null}
        loyalty={loyaltyStripData(settings, me !== null)}
      />
    </StoreShell>
  );
}
