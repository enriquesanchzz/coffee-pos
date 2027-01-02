import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { isOnlinePaymentReady } from "@/lib/clip";
import { listStoreCoupons } from "@/lib/online-store";
import { getBusinessSettings } from "@/lib/settings";
import { StoreShell } from "@/components/publico/store-shell";
import { StoreCheckout } from "@/components/publico/store-checkout";
import { openingHours, publicAddress } from "@/lib/store-text";
import { getSignedInCustomer } from "@/lib/customer-account";
import { loyaltyStripData } from "@/components/publico/loyalty-strip";
import { todayKey, zoneDeliveryDays } from "@/lib/delivery-schedule";
import { prisma } from "@/lib/prisma";

export async function generateMetadata(): Promise<Metadata> {
  const { publicSiteName } = await getBusinessSettings();
  return { title: { absolute: `Carrito · ${publicSiteName}` } };
}

export default async function TiendaCarritoPage() {
  const settings = await getBusinessSettings();
  if (!settings.storeOpen) redirect(settings.storeComingSoon ? "/tienda" : "/registro");
  const [me, onlinePayment] = await Promise.all([getSignedInCustomer(), isOnlinePaymentReady()]);
  const [coupons, saved] = me
    ? await Promise.all([
        listStoreCoupons(me.id),
        prisma.customer.findUnique({ where: { id: me.id }, select: { address: true } }),
      ])
    : [[], null];

  return (
    <StoreShell settings={settings}>
      <StoreCheckout
        config={{
          pickupEnabled: settings.storePickupEnabled,
          deliveryEnabled: settings.storeDeliveryEnabled,
          // Entregas programadas: los próximos días de reparto de cada zona.
          zones: settings.deliveryZones.map((z) => ({
            id: z.id,
            name: z.name,
            area: z.area,
            fee: z.fee,
            freeFrom: z.freeFrom,
            homeDelivery: z.homeDelivery,
            points: z.deliveryPoints,
            days: zoneDeliveryDays(z, settings.storeDeliveryCutoff),
          })),
          today: todayKey(),
          storeAddress: publicAddress(settings),
          storeHours: openingHours(settings),
          paymentMethods: settings.storePaymentMethods,
          onlinePayment,
        }}
        customer={me ? { name: me.name, phone: me.phone, address: saved?.address ?? null } : null}
        coupons={coupons}
        loyalty={loyaltyStripData(settings, me !== null)}
      />
    </StoreShell>
  );
}
