import { ModuleTabs } from "@/components/layout/module-screen";
import { ROUTE_SHEET_HREF } from "@/lib/delivery-schedule-shared";

// Los mismos botones en Pedidos en línea y en la hoja de ruta.
export function OrderTabs({ active, open, payments }: { active: string; open: number; payments: number }) {
  const paymentsHref = "/pedidos?estado=pagos";
  return (
    <ModuleTabs
      label="Estado de los pedidos"
      active={active}
      tabs={[
        { href: "/pedidos?estado=abiertos", label: "Por atender", count: open },
        // Pago en línea (lib/online-payments.ts): solo si hay algo que ver.
        ...(payments > 0 || active === paymentsHref ? [{ href: paymentsHref, label: "Pagos en línea", count: payments }] : []),
        { href: ROUTE_SHEET_HREF, label: "Hoja de ruta" },
        { href: "/pedidos?estado=entregados", label: "Entregados" },
        { href: "/pedidos?estado=cancelados", label: "Cancelados" },
      ]}
    />
  );
}
