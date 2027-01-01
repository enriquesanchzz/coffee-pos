"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Globe, ListChecks, Menu, PackageCheck, ShoppingBag, Wallet, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { BAR_MODULES, isInModule, type NavIconName, type NavModule } from "@/lib/navigation";
import { newOrdersLabel } from "@/lib/online-orders-alert";
import { CashMovementDialog } from "@/components/caja/cash-movement-dialog";
import { OnlineOrdersPanel } from "@/components/pos/online-orders-panel";
import { useBusinessSettings } from "./business-settings-context";
import { ConnectionBadge } from "./connection-status";
import { useOnlineOrders } from "./online-orders-context";
import { CashMenu, EmployeeAvatar, EmployeeMenu, MoreMenu, type NavShift } from "./nav-menus";
import { WebSignups } from "./web-signups";

const ICONS: Partial<Record<NavIconName, LucideIcon>> = {
  pos: ShoppingBag,
  caja: Wallet,
  pedidos: Globe,
  apartados: PackageCheck,
  checklists: ListChecks,
};

type OpenMenu = "caja" | "mas" | "empleado" | null;

// Botón de la barra. En celular va sobre la tarjeta blanca de abajo; desde
// md, sobre el acento configurable (lib/theme.ts --nav-active). El texto va
// en px: el ancho del botón es fijo y con la letra grande de Apariencia
// "Apartados" y "Checklists" se cortaban.
function tileClass(active: boolean, open: boolean, className?: string) {
  return cn(
    "relative flex h-[60px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-2xl text-[12px] font-medium transition-colors motion-reduce:transition-none min-[380px]:text-[13px] md:h-[68px] md:text-[14px] md:w-full md:flex-shrink-0 md:gap-1",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary md:focus-visible:ring-primary-foreground",
    active
      ? "bg-warning-muted font-semibold md:bg-nav-active md:text-nav-active-foreground md:focus-visible:ring-nav-active-foreground"
      : open
        ? "bg-muted md:bg-primary-foreground/20"
        : "hover:bg-muted md:hover:bg-primary-foreground/10",
    className
  );
}

// Navegación de toda la app (rediseño, fase 7): barra de 92 px a la
// izquierda desde md; en celular, cinco botones abajo. Es un solo <nav>: lo
// que cambia es el acomodo. Lo demás de lib/navigation.ts está en "Más".
export function Sidebar({
  employeeId,
  employeeName,
  isAdmin,
  passwordSession,
  shift,
}: {
  employeeId: string;
  employeeName: string;
  isAdmin: boolean;
  // Con PIN, los módulos de administración llevan candado.
  passwordSession: boolean;
  shift: NavShift | null;
}) {
  const { publicLogoUrl, businessName } = useBusinessSettings();
  const pathname = usePathname();
  const router = useRouter();
  const { counts } = useOnlineOrders();
  const newOrders = counts?.nuevos ?? 0;
  const [menu, setMenu] = useState<OpenMenu>(null);
  const [ordersOpen, setOrdersOpen] = useState(false);
  const [movementOpen, setMovementOpen] = useState(false);
  const toggle = (name: OpenMenu) => setMenu((current) => (current === name ? null : name));
  const close = () => setMenu(null);

  useEffect(() => {
    setMenu(null);
    setOrdersOpen(false);
  }, [pathname]);

  // En el POS con la caja abierta, Caja y Pedidos se resuelven sin salir de
  // la venta: Caja abre su menú y Pedidos, el panel rápido.
  const selling = pathname === "/pos" && shift !== null;
  const inBar = BAR_MODULES.some((mod) => isInModule(pathname, mod));
  const inChecklists = isInModule(pathname, BAR_MODULES.find((mod) => mod.icon === "checklists")!);

  function renderModule(mod: NavModule) {
    const Icon = ICONS[mod.icon] ?? Menu;
    const active = isInModule(pathname, mod);
    const label = mod.shortLabel ?? mod.label;
    const isOrders = mod.icon === "pedidos";
    const isCash = mod.icon === "caja";
    const overdue = isCash && shift?.overdue === true;
    const content = (
      <>
        <span className="relative">
          <Icon className="h-6 w-6" aria-hidden="true" />
          {isOrders && newOrders > 0 && (
            <span
              data-testid="pedidos-nuevos"
              aria-hidden="true"
              className="absolute -right-3.5 -top-2 flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive-solid px-1 text-xs font-semibold tabular-nums text-destructive-foreground"
            >
              {newOrders}
            </span>
          )}
          {overdue && (
            <span
              data-testid="caja-vencida"
              aria-hidden="true"
              className={cn(
                "absolute -right-1.5 -top-1 h-3 w-3 rounded-full bg-warning",
                active ? "md:bg-nav-active-foreground" : "md:bg-nav-active"
              )}
            />
          )}
        </span>
        <span className="max-w-full truncate leading-tight">{label}</span>
      </>
    );
    const name = isOrders
      ? `Pedidos en línea${newOrders > 0 ? ` (${newOrdersLabel(newOrders)})` : ""}`
      : overdue
        ? "Caja (falta el corte)"
        : label;
    const className = tileClass(active, isCash && menu === "caja", mod.icon === "checklists" ? "hidden md:flex" : undefined);

    if (selling && (isCash || isOrders)) {
      return (
        <button
          key={mod.href}
          type="button"
          aria-label={name}
          aria-haspopup="dialog"
          aria-expanded={isCash ? menu === "caja" : ordersOpen}
          data-testid={isOrders ? "boton-pedidos" : undefined}
          onClick={() => {
            if (isCash) return toggle("caja");
            close();
            setOrdersOpen(true);
          }}
          className={className}
        >
          {content}
        </button>
      );
    }
    return (
      <Link key={mod.href} href={mod.href} aria-label={name} aria-current={active ? "page" : undefined} onClick={close} className={className}>
        {content}
      </Link>
    );
  }

  return (
    <>
      <nav
        aria-label="Módulos"
        className="flex flex-shrink-0 flex-col border-t border-border bg-card pb-[env(safe-area-inset-bottom)] text-foreground md:w-[92px] md:items-center md:gap-1.5 md:overflow-y-auto md:border-0 md:bg-primary md:px-1.5 md:py-4 md:text-primary-foreground print:hidden"
      >
        <div className="hidden h-14 w-14 flex-shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-background text-2xl font-semibold text-foreground md:mb-1.5 md:flex">
          {publicLogoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- URL libre de Configuración, sin dominio fijo que optimizar.
            <img src={publicLogoUrl} alt={businessName} className="h-full w-full object-contain" />
          ) : (
            <span role="img" aria-label={businessName}>
              {businessName.trim().charAt(0).toUpperCase()}
            </span>
          )}
        </div>
        <div className="order-last grid grid-cols-5 gap-1 px-2 py-1.5 md:order-none md:flex md:w-full md:flex-col md:gap-1.5 md:p-0">
          {BAR_MODULES.map(renderModule)}
          <button
            type="button"
            aria-haspopup="dialog"
            aria-expanded={menu === "mas"}
            onClick={() => toggle("mas")}
            // En celular, Checklists también vive en "Más".
            className={cn(tileClass(!inBar, menu === "mas"), inChecklists && "max-md:bg-warning-muted max-md:font-semibold")}
          >
            <Menu className="h-6 w-6" aria-hidden="true" />
            <span className="leading-tight">Más</span>
          </button>
        </div>
        {/* Avisos y empleado, hasta abajo de la barra. */}
        <div aria-hidden="true" className="hidden md:block md:flex-1" />
        {/* Avisos: en celular, una franja sobre los botones; solo ocupa lugar
            cuando hay algo que decir. */}
        <div className="flex items-center gap-2 px-3 pt-2 empty:hidden md:w-full md:flex-shrink-0 md:flex-col md:px-0 md:pt-3">
          <ConnectionBadge />
          <WebSignups employeeId={employeeId} />
        </div>
        <button
          type="button"
          aria-label={`Atiende ${employeeName}. Cambiar de empleado`}
          aria-haspopup="dialog"
          aria-expanded={menu === "empleado"}
          onClick={() => toggle("empleado")}
          className={cn(tileClass(false, menu === "empleado"), "hidden md:flex md:h-[76px]")}
        >
          <EmployeeAvatar name={employeeName} />
          <span className="max-w-full truncate leading-tight">{employeeName.trim().split(/\s+/)[0]}</span>
        </button>
      </nav>

      {/* Fuera del <nav>: no heredan sus colores. */}
      {shift && (
        <>
          <CashMenu
            open={menu === "caja"}
            onClose={close}
            shift={shift}
            onMovement={() => {
              close();
              setMovementOpen(true);
            }}
          />
          <CashMovementDialog open={movementOpen} onOpenChange={setMovementOpen} shiftId={shift.id} employeeId={employeeId} />
          <OnlineOrdersPanel
            open={ordersOpen}
            onOpenChange={setOrdersOpen}
            employeeId={employeeId}
            onCharge={(orderId) => router.push(`/pos?pedido=${orderId}`)}
          />
        </>
      )}
      <MoreMenu
        open={menu === "mas"}
        onClose={close}
        isAdmin={isAdmin}
        passwordSession={passwordSession}
        employeeName={employeeName}
        onChangeEmployee={() => setMenu("empleado")}
      />
      <EmployeeMenu open={menu === "empleado"} onClose={close} employeeName={employeeName} />
    </>
  );
}
