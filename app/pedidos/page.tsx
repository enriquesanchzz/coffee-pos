import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentEmployee, resolveRoleName } from "@/lib/session";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { countOrders, countPaymentsToWatch, listOnlineOrders } from "@/lib/online-store";
import { getBusinessSettings } from "@/lib/settings";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { ModuleHeader } from "@/components/layout/module-screen";
import { OnlineOrdersBoard } from "@/components/pedidos/online-orders-board";
import { OrderSoundToggle } from "@/components/pedidos/order-sound-toggle";
import { OrderTabs } from "@/components/pedidos/order-tabs";
import { todayKey } from "@/lib/delivery-schedule";
import { getPhotosByVariant, getStorageLocationsByVariant } from "@/lib/pet-stock";

export const metadata: Metadata = { title: "Pedidos en línea" };

const SECTIONS = {
  abiertos: { emptyTitle: "Todo al día", emptyText: "Los pedidos de la tienda aparecen aquí solos." },
  pagos: { emptyTitle: "Sin pagos pendientes", emptyText: undefined },
  entregados: { emptyTitle: "Todavía no hay entregados", emptyText: undefined },
  cancelados: { emptyTitle: "Sin cancelados", emptyText: undefined },
} as const;
type Section = keyof typeof SECTIONS;

// Pedidos de la tienda en línea (lib/online-store.ts): cualquiera que venda
// los atiende — marcar listo, avisar por WhatsApp, cobrar en caja, cancelar.
export default async function PedidosPage({ searchParams }: { searchParams: Promise<{ estado?: string }> }) {
  const employee = await getCurrentEmployee();
  if (!employee) redirect("/");
  const isAdmin = resolveRoleName(employee, DEFAULT_BRANCH_ID) === "ADMINISTRADOR";
  const { estado } = await searchParams;
  const current: Section = estado && Object.hasOwn(SECTIONS, estado) ? (estado as Section) : "abiertos";
  const [orders, counts, payments, settings] = await Promise.all([
    listOnlineOrders(current),
    countOrders(),
    countPaymentsToWatch(),
    getBusinessSettings(),
  ]);
  const variantIds = orders.flatMap((o) => o.items.map((i) => i.productVariantId));
  // Para surtir: dónde está cada artículo de los pedidos por atender.
  const [photos, locations] = await Promise.all([
    getPhotosByVariant(variantIds),
    current === "abiertos" ? getStorageLocationsByVariant(variantIds) : {},
  ]);

  return (
    <AuthenticatedShell isAdmin={isAdmin} employeeName={employee.name} contentClassName="overflow-hidden">
      <OnlineOrdersBoard
        key={current}
        header={
          <ModuleHeader
            title="Pedidos en línea"
            description={settings.onlineStoreEnabled ? undefined : "La tienda en línea está cerrada (Administración → Sitio web)."}
            action={<OrderSoundToggle />}
          >
            <OrderTabs active={`/pedidos?estado=${current}`} open={counts.abiertos} payments={payments} />
          </ModuleHeader>
        }
        employeeId={employee.id}
        orders={orders}
        isOpenList={current === "abiertos"}
        locations={locations}
        photos={photos}
        emptyTitle={SECTIONS[current].emptyTitle}
        emptyText={SECTIONS[current].emptyText}
        storeName={settings.publicSiteName}
        storeAddress={settings.address}
        isAdmin={isAdmin}
        today={todayKey()}
      />
    </AuthenticatedShell>
  );
}
