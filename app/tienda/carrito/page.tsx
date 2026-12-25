import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getBusinessSettings } from "@/lib/settings";
import { StoreShell } from "@/components/publico/store-shell";
import { StoreCheckout } from "@/components/publico/store-checkout";
import { openingHours, publicAddress } from "@/lib/store-text";
import { getSignedInCustomer } from "@/lib/customer-account";
import { loyaltyStripData } from "@/components/publico/loyalty-strip";
import { todayKey, zoneDeliveryDates } from "@/lib/delivery-schedule";

export async function generateMetadata(): Promise<Metadata> {
  const { publicSiteName } = await getBusinessSettings();
  return { title: { absolute: `Carrito · ${publicSiteName}` } };
}

export default async function TiendaCarritoPage() {
  const settings = await getBusinessSettings();
  if (!settings.storeOpen) redirect(settings.storeComingSoon ? "/tienda" : "/registro");
  const me = await getSignedInCustomer();

  return (
    <StoreShell settings={settings}>
      <StoreCheckout
        config={{
          pickupEnabled: settings.storePickupEnabled,
          deliveryEnabled: settings.storeDeliveryEnabled,
          // Entregas programadas: los próximos días de reparto de cada zona.
          zones: settings.deliveryZones.map(({ id, name, area, fee, deliveryDays }) => ({
            id,
            name,
            area,
            fee,
            dates: zoneDeliveryDates(deliveryDays, settings.storeDeliveryCutoff),
          })),
          today: todayKey(),
          freeDeliveryFrom: settings.storeFreeDeliveryFrom,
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
