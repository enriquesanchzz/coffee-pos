"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  Globe,
  Home,
  LayoutGrid,
  ListChecks,
  Lock,
  Menu,
  Package,
  PackageCheck,
  ReceiptText,
  ShoppingBag,
  SlidersHorizontal,
  Tag,
  Truck,
  User,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ADMIN_MODULES, BAR_MODULES, isAdminArea, isInModule, type NavIconName, type NavModule } from "@/lib/navigation";
import { newOrdersLabel } from "@/lib/online-orders-alert";
import { CashMovementDialog } from "@/components/caja/cash-movement-dialog";
import { OnlineOrdersPanel } from "@/components/pos/online-orders-panel";
import { useBusinessSettings } from "./business-settings-context";
import { ConnectionBadge } from "./connection-status";
import { useOnlineOrders } from "./online-orders-context";
import { CashMenu, EmployeeAvatar, EmployeeMenu, MoreMenu, type NavShift } from "./nav-menus";
import { WebSignups } from "./web-signups";

export const MODULE_ICONS: Record<NavIconName, LucideIcon> = {
  pos: ShoppingBag,
  caja: Wallet,
  pedidos: Globe,
  apartados: PackageCheck,
  checklists: ListChecks,
  resumen: Home,
  ventas: ReceiptText,
  clientes: Users,
  productos: LayoutGrid,
  inventario: Package,
  compras: Truck,
  descuentos: Tag,
  reportes: BarChart3,
  empleados: User,
  ajustes: SlidersHorizontal,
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

function NewOrdersBadge({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <span
      data-testid="pedidos-nuevos"
      aria-hidden="true"
      className="absolute -right-3.5 -top-2 flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive-solid px-1 text-xs font-semibold tabular-nums text-destructive-foreground"
    >
      {count}
    </span>
  );
}

// Navegación de toda la app: barra de 92 px a la izquierda desde md; en
// celular, cinco botones abajo. Es un solo <nav>: lo que cambia es el
// acomodo. Tiene dos modos: al vender (BAR_MODULES) y en administración
// (ADMIN_MODULES). "Más" entra al segundo y "Vender" regresa.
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
  const managing = isAdmin && isAdminArea(pathname);
  const navRef = useRef<HTMLElement>(null);
  // En pantallas bajas la barra se desplaza: el módulo abierto queda a la vista.
  useEffect(() => {
    navRef.current?.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest" });
  }, [pathname]);
  const inChecklists = isInModule(pathname, BAR_MODULES.find((mod) => mod.icon === "checklists")!);

  function renderModule(mod: NavModule) {
    const Icon = MODULE_ICONS[mod.icon];
    const active = isInModule(pathname, mod);
    const label = mod.shortLabel ?? mod.label;
    const isOrders = mod.icon === "pedidos";
    const isCash = mod.icon === "caja";
    const overdue = isCash && shift?.overdue === true;
    const content = (
      <>
        <span className="relative">
          <Icon className="h-6 w-6" aria-hidden="true" />
          {isOrders && <NewOrdersBadge count={newOrders} />}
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

  // "Vender" conserva el contador de pedidos nuevos: en administración no hay
  // botón de Pedidos.
  function renderAdminModules() {
    const inMobileBar = ADMIN_MODULES.some((mod) => mod.inMobileBar && isInModule(pathname, mod));
    return (
      <>
        <Link
          href="/pos"
          aria-label={`Vender${newOrders > 0 ? ` (${newOrdersLabel(newOrders)})` : ""}`}
          className={tileClass(false, false, "md:mb-1 md:h-[60px] md:border md:border-primary-foreground/30")}
        >
          <span className="relative">
            <ShoppingBag className="h-6 w-6" aria-hidden="true" />
            <NewOrdersBadge count={newOrders} />
          </span>
          <span className="leading-tight">Vender</span>
        </Link>
        {ADMIN_MODULES.map((mod) => {
          const Icon = MODULE_ICONS[mod.icon];
          const active = isInModule(pathname, mod);
          return (
            <Link
              key={mod.href}
              href={mod.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                // 13 px: "Descuentos" cabe también con la tipografía más ancha.
                tileClass(active, false, cn("md:h-[58px] md:gap-0.5 md:text-[13px] md:tracking-tight", !mod.inMobileBar && "hidden md:flex")),
                // En celular, los módulos que no están en la barra salen de Resumen.
                mod.exact && !inMobileBar && "max-md:bg-warning-muted max-md:font-semibold"
              )}
            >
              <Icon className="h-6 w-6" aria-hidden="true" />
              <span className="max-w-full truncate leading-tight">{mod.label}</span>
            </Link>
          );
        })}
      </>
    );
  }

  return (
    <>
      <nav
        ref={navRef}
        aria-label="Módulos"
        className="flex flex-shrink-0 flex-col border-t border-border bg-card pb-[env(safe-area-inset-bottom)] text-foreground md:w-[92px] md:items-center md:gap-1.5 md:overflow-y-auto md:border-0 md:bg-primary md:px-1.5 md:py-4 md:text-primary-foreground print:hidden"
      >
        <div
          className={cn(
            "hidden h-14 w-14 flex-shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-background text-2xl font-semibold text-foreground md:mb-1.5",
            !managing && "md:flex"
          )}
        >
          {publicLogoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- URL libre de Configuración, sin dominio fijo que optimizar.
            <img src={publicLogoUrl} alt={businessName} className="h-full w-full object-contain" />
          ) : (
            <span role="img" aria-label={businessName}>
              {businessName.trim().charAt(0).toUpperCase()}
            </span>
          )}
        </div>
        <div className={cn("order-last grid grid-cols-5 gap-1 px-2 py-1.5 md:order-none md:flex md:w-full md:flex-col md:p-0", managing ? "md:gap-1" : "md:gap-1.5")}>
          {managing ? (
            renderAdminModules()
          ) : (
            <>
              {BAR_MODULES.map(renderModule)}
              <button
                type="button"
                aria-haspopup="dialog"
                aria-expanded={menu === "mas"}
                onClick={() => toggle("mas")}
                // Solo en celular: ahí están también Checklists y el empleado.
                className={cn(tileClass(false, menu === "mas", "md:hidden"), inChecklists && "max-md:bg-warning-muted max-md:font-semibold")}
              >
                <Menu className="h-6 w-6" aria-hidden="true" />
                <span className="leading-tight">Más</span>
              </button>
              {isAdmin && (
                <Link
                  href="/administracion"
                  aria-label={passwordSession ? "Más: administración" : "Más: administración, pide contraseña"}
                  className={tileClass(false, false, "hidden md:flex")}
                >
                  <span className="relative">
                    <Menu className="h-6 w-6" aria-hidden="true" />
                    {!passwordSession && <Lock className="absolute -right-4 -top-1 h-3.5 w-3.5" aria-hidden="true" />}
                  </span>
                  <span className="leading-tight">Más</span>
                </Link>
              )}
            </>
          )}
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
