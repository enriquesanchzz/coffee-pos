import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentEmployee, resolveRoleName } from "@/lib/session";
import { DEFAULT_BRANCH_ID } from "@/lib/constants";
import { countOrders, countPaymentsToWatch, listOnlineOrders } from "@/lib/online-store";
import { isOnlinePaymentReady } from "@/lib/clip";
import { getBusinessSettings } from "@/lib/settings";
import { payOptionsPhrase } from "@/lib/store-text";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { SectionLayout, SectionLinksNav } from "@/components/layout/section-nav";
import { OnlineOrdersBoard } from "@/components/pedidos/online-orders-board";
import { todayKey } from "@/lib/delivery-schedule";
import { getStorageLocationsByVariant } from "@/lib/pet-stock";
import { ROUTE_SHEET_HREF } from "@/lib/delivery-schedule-shared";

export const metadata: Metadata = { title: "Pedidos en línea" };

const SECTIONS = [
  { key: "abiertos", label: "Por atender" },
  // Pago en línea (lib/online-payments.ts): solo se muestra si hay algo que ver.
  { key: "pagos", label: "Pagos en línea" },
  { key: "entregados", label: "Entregados" },
  { key: "cancelados", label: "Cancelados" },
] as const;

// Pedidos de la tienda en línea (lib/online-store.ts): cualquiera que venda
// los atiende — marcar listo, avisar por WhatsApp, cobrar en caja, cancelar.
export default async function PedidosPage({ searchParams }: { searchParams: Promise<{ estado?: string }> }) {
  const employee = await getCurrentEmployee();
  if (!employee) redirect("/");
  const isAdmin = resolveRoleName(employee, DEFAULT_BRANCH_ID) === "ADMINISTRADOR";
  const { estado } = await searchParams;
  const current = SECTIONS.find((s) => s.key === estado) ?? SECTIONS[0];
  const [orders, counts, payments, settings, onlinePayment] = await Promise.all([
    listOnlineOrders(current.key),
    countOrders(),
    countPaymentsToWatch(),
    getBusinessSettings(),
    isOnlinePaymentReady(),
  ]);
  // Para surtir: dónde está cada artículo de los pedidos por atender.
  const locations =
    current.key === "abiertos" ? await getStorageLocationsByVariant(orders.flatMap((o) => o.items.map((i) => i.productVariantId))) : {};
  const sections = SECTIONS.filter((s) => s.key !== "pagos" || payments > 0 || current.key === "pagos").map((s) => ({
    href: `/pedidos?estado=${s.key}`,
    label: s.key === "abiertos" ? `${s.label} (${counts.abiertos})` : s.key === "pagos" ? `${s.label} (${payments})` : s.label,
  }));
  // Entregas programadas: la hoja de ruta del día (lib/delivery-schedule-shared.ts).
  sections.push({ href: ROUTE_SHEET_HREF, label: "Hoja de ruta" });

  return (
    <AuthenticatedShell isAdmin={isAdmin} employeeName={employee.name} contentClassName="overflow-hidden">
      <SectionLayout
        title="Pedidos en línea"
        description={
          settings.onlineStoreEnabled
            ? `De la tienda de ${settings.publicSiteName}. Se pagan ${payOptionsPhrase(settings, onlinePayment)}.`
            : "La tienda en línea está cerrada (Administración → Sitio web)."
        }
        nav={<SectionLinksNav label="Estado de los pedidos" sections={sections} active={`/pedidos?estado=${current.key}`} />}
      >
        <OnlineOrdersBoard
          employeeId={employee.id}
          orders={orders}
          locations={locations}
          emptyText={current.key === "abiertos" ? "No hay pedidos por atender." : current.key === "pagos" ? "No hay pagos en línea pendientes." : "Todavía no hay pedidos aquí."}
          storeName={settings.publicSiteName}
          storeAddress={settings.address}
          isAdmin={isAdmin}
          today={todayKey()}
        />
      </SectionLayout>
    </AuthenticatedShell>
  );
}
